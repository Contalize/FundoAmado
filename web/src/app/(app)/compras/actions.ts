"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import {
  categoriaDoMercado,
  ehSecao,
  extrairUnidadeItem,
  interpretarItemCompra,
  multiplicadorQuantidade,
  tipoDePreco,
  normalizar,
  precoValido,
  quantidadeDoBipe,
  quantidadeEhTamanho,
  separarItens,
  sugerirSecao,
  totalSeTodosComPreco,
  ultimaCompra,
  ultimoPreco,
  ehMesmoProduto,
  somarQuantidades,
  type ItemParecido,
} from "@/lib/compras";
import type { ItemCompra, ResponsavelTipo } from "@/lib/supabase/types";
import { ausenteNoBanco, listasDaFamilia } from "@/lib/consulta";
import { msgErro } from "@/lib/erros";
import { lerDadosDaLista, montarParticipantes } from "@/lib/listas";
import { gravarParticipantes } from "@/lib/listas-db";
import { ehUuid, numero, opcional, porcentagem, texto, VALOR_MAXIMO } from "@/lib/form";
import { categoriaServeTipo, validarLancamento } from "@/lib/lancamentos";
import { resolverPagador } from "@/lib/pagador";
import { hojeSP } from "@/lib/periodo";
import { ehUnidade, lerNumero, lerPacote } from "@/lib/embalagem";
import { normalizarEan, textoParaCatalogo } from "@/lib/produtos";
import { extrairDadosNFCe } from "@/lib/cupom";
import { vencimentoDaCompra } from "@/lib/cartoes";
import { contaServeResp } from "@/lib/contas";
import { regraDaForma } from "@/lib/lancamento-rapido";
import type { createClient } from "@/lib/supabase/server";

const revalidar = () => {
  revalidatePath("/compras");
  revalidatePath("/dashboard");
};

const emCentavos = (n: number) => Math.round(n * 100) / 100;

// Coluna que ainda não existe no banco (antes da 0033): 42703 do Postgres ou PGRST204 do PostgREST (cache do schema).
const SEM_COLUNA = ["42703", "PGRST204"];

// Campo "preco" do formulário: vazio = sem preço; aceita vírgula ("6,90") e milhar ("1.250,90"). "invalido" barra a ação.
function lerPreco(formData: FormData): number | null | "invalido" {
  if (texto(formData, "preco") === "") return null;
  const n = emCentavos(numero(formData, "preco"));
  return precoValido(n) ? n : "invalido";
}

export async function criarLista(formData: FormData): Promise<ActionResult & { id?: string }> {
  return comContexto(async (ctx, supabase) => {
    const nome = texto(formData, "nome");
    if (!nome || nome.length > 60) return falha("O nome da lista deve ter de 1 a 60 caracteres.");

    // "Quem vê?": o formulário manda `quem_ve` e um `com` por pessoa marcada. Todas as outras marcadas (ou sozinho na
    // família, ou formulário antigo sem `quem_ve`) = a família inteira, inclusive quem entrar depois (null).
    const outros = ctx.members.filter((m) => m.id !== ctx.memberId).map((m) => m.id);
    const marcados = [...new Set(formData.getAll("com").map(String))];
    if (outros.length > 0 && marcados.some((id) => !outros.includes(id))) return falha("Pessoa inválida.");
    // Com uma só outra pessoa o formulário mostra uma caixa só ("Só eu vejo"): marcada = só o criador.
    const compartilhadaCom =
      outros.length > 0 && formData.has("so_eu")
        ? []
        : outros.length === 0 || !formData.has("quem_ve") || marcados.length === outros.length
          ? null
          : marcados;

    const extras = lerDadosDaLista(formData);
    if ("erro" in extras) return falha(extras.erro);
    const participantes = montarParticipantes(
      formData.getAll("p_membro").map(String),
      formData.getAll("p_nome").map(String),
      ctx.members.map((m) => ({ id: m.id, nome: m.profiles?.display_name ?? "Alguém" })),
    );
    if (!participantes) return falha("Pessoa inválida.");

    // Devolve o id para a tela abrir a lista recém-criada.
    const { data, error } = await supabase
      .from("listas_compras")
      .insert({
        household_id: ctx.householdId,
        nome,
        created_by: ctx.userId,
        compartilhada_com: compartilhadaCom,
        ...extras.campos,
      })
      .select("id")
      .returns<{ id: string }[]>();
    if (error) {
      return falha(error.code === "23505" ? "Já existe uma lista com esse nome." : msgErro(error, "Não foi possível criar a lista."));
    }
    const id = data?.[0]?.id;
    const erroPessoas = id && participantes.length ? await gravarParticipantes(supabase, ctx, id, participantes) : null;
    revalidar();
    return { ...OK, error: erroPessoas ? "A lista foi criada, mas os participantes não foram salvos." : null, id };
  });
}

// Os itens vão junto (on delete cascade).
export async function excluirLista(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Lista inválida.");
    const { error } = await supabase
      .from("listas_compras")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir a lista."));
    revalidar();
    return OK;
  });
}

// Um ou vários itens de uma vez ("leite, pão, ovos" ou uma lista colada: separarItens), num insert só.
// Quantidade, preço e seção do formulário valem só para um item. `secao` ausente ou fora da lista: o nome decide
// (sugerirSecao). Sem preço informado, entra o último preço conhecido de cada item (0013).
export async function adicionarItem(listaId: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const nomes = separarItens(texto(formData, "nome"));
    const quantidade = opcional(formData, "quantidade");
    const precoInformado = lerPreco(formData);
    const escolhida = formData.get("secao");
    if (nomes.length === 0 || nomes.some((n) => n.length > 80)) return falha("Cada item deve ter de 1 a 80 caracteres.");
    if (nomes.length > 100) return falha("Até 100 itens de uma vez.");
    if (quantidade && quantidade.length > 30) return falha("A quantidade pode ter até 30 caracteres.");
    if (precoInformado === "invalido") return falha("Preço inválido.");
    if (nomes.length > 1 && (quantidade || precoInformado !== null || ehSecao(escolhida))) {
      return falha("Quantidade, preço e seção valem para um item de cada vez.");
    }

    // O que já está na lista (a comprar ou no carrinho) não se repete: a pessoa vê o item e marca. Nem o que
    // aparece duas vezes no mesmo texto.
    const { data: naLista, error: erroLeitura } = await supabase
      .from("itens_compra")
      .select("nome")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", listaId)
      .is("arquivado_em", null)
      .returns<{ nome: string }[]>();
    if (erroLeitura) return falha(msgErro(erroLeitura, "Não foi possível adicionar o item."));
    const vistos = new Set((naLista ?? []).map((i) => normalizar(i.nome)));
    const novos = nomes.filter((nome) => {
      const chave = normalizar(nome);
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
    if (novos.length === 0) {
      return falha(nomes.length === 1 ? `"${nomes[0]}" já está na lista.` : "Esses itens já estão na lista.");
    }

    // Falha ao ler o histórico (ex.: antes da 0013) não impede de adicionar: o item entra sem preço.
    let historico: { nome: string; preco: number | null; quantidade?: string | null }[] = [];
    if (precoInformado === null) {
      const { data } = await supabase
        .from("itens_compra")
        .select("nome, preco, quantidade")
        .eq("household_id", ctx.householdId)
        .in("lista_id", await listasDaFamilia(supabase, ctx.householdId))
        .not("preco", "is", null)
        .order("created_at", { ascending: false })
        .limit(400)
        .returns<{ nome: string; preco: number | null; quantidade?: string | null }[]>();
      historico = data ?? [];
    }

    const { error } = await supabase.from("itens_compra").insert(
      novos.map((nome) => {
        const preco = precoInformado ?? ultimoPreco(historico, nome, tipoDePreco(quantidade));
        return {
          household_id: ctx.householdId,
          lista_id: listaId,
          nome,
          quantidade,
          secao: ehSecao(escolhida) ? escolhida : sugerirSecao(nome),
          created_by: ctx.userId,
          // Só quando há preço: sem ele o insert não depende da coluna (0013).
          ...(preco !== null ? { preco } : {}),
          ...(novos.length === 1 && normalizarEan(texto(formData, "ean"))
            ? { ean: normalizarEan(texto(formData, "ean")) }
            : {}),
        };
      }),
    );
    if (error) return falha(msgErro(error, "Não foi possível adicionar o item."));
    revalidar();
    return OK;
  });
}

// Corrige nome, quantidade, seção (0014) e preço (0013; vazio apaga). Não deixa o novo nome repetir outro item
// da mesma lista.
export async function editarItem(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Item inválido.");
    const nome = texto(formData, "nome");
    const quantidade = opcional(formData, "quantidade");
    const secao = formData.get("secao");
    const preco = lerPreco(formData);
    if (!nome || nome.length > 80) return falha("O item deve ter de 1 a 80 caracteres.");
    if (quantidade && quantidade.length > 30) return falha("A quantidade pode ter até 30 caracteres.");
    if (!ehSecao(secao)) return falha("Seção inválida.");
    if (preco === "invalido") return falha("Preço inválido.");
    // Código e tamanho só entram quando a ficha os manda (bipe ou comparação). Vazio apaga.
    const eanBruto = texto(formData, "ean");
    const ean = eanBruto ? normalizarEan(eanBruto) : null;
    if (eanBruto && !ean) return falha("Código de barras inválido.");
    // Quantidade em kg/litro não tem tamanho de pacote, venha o que vier no formulário.
    const porPeso = tipoDePreco(quantidade) !== "pacote";
    const tamanho = porPeso || formData.has("tam") ? lerEmbalagem(porPeso ? new FormData() : formData) : null;
    if (tamanho && "erro" in tamanho) return falha(tamanho.erro);
    // "Comprei", "Não tinha" e "Depois" da ficha; sem o campo, a marca do item não muda.
    const marca = texto(formData, "estado");
    if (marca && !["comprei", "nao_tinha", "depois", "pendente"].includes(marca)) return falha("Item inválido.");
    // Observação (0039): só entra quando a ficha a manda. Vazio apaga.
    const obs = opcional(formData, "obs");
    if (obs && obs.length > 200) return falha("A observação pode ter até 200 caracteres.");
    const comMarca = marca
      ? {
          comprado_em: marca === "comprei" ? new Date().toISOString() : null,
          situacao: marca === "nao_tinha" || marca === "depois" ? marca : null,
        }
      : {};

    const { data: atual, error: erroItem } = await supabase
      .from("itens_compra")
      .select("lista_id, nome")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .maybeSingle<{ lista_id: string; nome?: string }>();
    if (erroItem) return falha(msgErro(erroItem, "Não foi possível salvar o item."));
    if (!atual) return falha("Item não encontrado. Recarregue a página.");

    const { data: outros, error: erroOutros } = await supabase
      .from("itens_compra")
      .select(ean ? "nome, ean" : "nome")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", atual.lista_id)
      .is("arquivado_em", null)
      .neq("id", id)
      .returns<{ nome: string; ean?: string | null }[]>();
    if (erroOutros) return falha(msgErro(erroOutros, "Não foi possível salvar o item."));
    if (normalizar(atual.nome ?? "") !== normalizar(nome) && outros?.some((i) => normalizar(i.nome) === normalizar(nome))) {
      return falha(`"${nome}" já está na lista.`);
    }
    const dono = ean ? outros?.find((i) => i.ean === ean) : undefined;
    if (dono) return falha(`Este código de barras já está em "${dono.nome}" nesta lista.`);

    // Ficha aberta antes de a outra pessoa pôr o item no carrinho: "Não tinha"/"Depois" dali não o tira de lá.
    const foraDoCarrinho = marca !== "" && marca !== "comprei" && !formData.has("noCarrinho");
    const campos = { nome, quantidade, secao, preco, ...(formData.has("ean") ? { ean } : {}), ...(tamanho ? tamanho.campos : {}), ...(formData.has("obs") ? { obs } : {}) };
    const atualizar = (extra: object) => {
      const consulta = supabase
        .from("itens_compra")
        .update({ ...campos, ...extra })
        .eq("id", id)
        .eq("household_id", ctx.householdId)
        .is("arquivado_em", null);
      return (foraDoCarrinho ? consulta.is("comprado_em", null) : consulta).select("id");
    };
    let { data, error } = await atualizar(comMarca);
    // Sem a 0038, "Comprei" e desmarcar continuam salvando; só "Não tinha"/"Depois" precisam da coluna.
    if (comMarca.situacao === null && SEM_COLUNA.includes(error?.code ?? "")) {
      ({ data, error } = await atualizar({ comprado_em: comMarca.comprado_em }));
    }
    if (error) return falha(msgErro(error, "Não foi possível salvar o item."));
    // Outra pessoa pode ter limpado, excluído ou pegado o item entre a leitura e o update.
    if (!data?.length) return falha("Item não encontrado. Recarregue a página.");
    revalidar();
    return OK;
  });
}

// Traz de volta os itens da última compra (os arquivados no mesmo instante), com quantidade, seção e último
// preço, menos o que já está na lista agora.
export async function repetirUltimaCompra(listaId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const [{ data: arquivados, error: erroArquivados }, { data: ativos, error: erroAtivos }] = await Promise.all([
      supabase
        .from("itens_compra")
        .select("*")
        .eq("household_id", ctx.householdId)
        .eq("lista_id", listaId)
        .not("arquivado_em", "is", null)
        .order("arquivado_em", { ascending: false })
        .limit(200)
        .returns<ItemCompra[]>(),
      supabase
        .from("itens_compra")
        .select("nome")
        .eq("household_id", ctx.householdId)
        .eq("lista_id", listaId)
        .is("arquivado_em", null)
        .returns<{ nome: string }[]>(),
    ]);
    if (erroArquivados || erroAtivos) return falha("Não foi possível repetir a compra.");

    const ultima = ultimaCompra(arquivados ?? []);
    if (ultima.length === 0) return falha("Ainda não há uma compra anterior nesta lista.");
    const presentes = new Set((ativos ?? []).map((i) => normalizar(i.nome)));
    const novos = ultima.filter((i) => !presentes.has(normalizar(i.nome)));
    if (novos.length === 0) return falha("Os itens da última compra já estão na lista.");

    const { error } = await supabase.from("itens_compra").insert(
      novos.map((i) => ({
        household_id: ctx.householdId,
        lista_id: listaId,
        nome: i.nome,
        quantidade: i.quantidade,
        secao: i.secao,
        created_by: ctx.userId,
        ...(i.preco != null ? { preco: i.preco } : {}),
        ...(i.obs ? { obs: i.obs } : {}),
        ...(i.pack_size != null ? { pack_size: i.pack_size, pack_unit: i.pack_unit, pack_count: i.pack_count } : {}),
      })),
    );
    if (error) return falha(msgErro(error, "Não foi possível repetir a compra."));
    revalidar();
    return OK;
  });
}

// "Usar esta" do comparador: o preço (de um pacote) e o tamanho vão para o item. A quantidade só muda quando a pessoa
// vai levar mais de um, ou quando estava em peso/medida (o preço passou a ser por pacote).
export async function aplicarEmbalagem(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Item inválido.");
    const preco = lerPreco(formData);
    if (preco === null || preco === "invalido") return falha("Preço inválido.");
    const lida = lerEmbalagem(formData);
    if ("erro" in lida) return falha(lida.erro);
    const levar = quantidadeDoBipe(texto(formData, "levar"));
    if (levar === "invalida") return falha("Quantidade inválida: use um número inteiro de 1 a 99.");

    const { data: item, error: erroItem } = await supabase
      .from("itens_compra")
      .select("*")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .maybeSingle<ItemCompra>();
    if (erroItem) return falha(msgErro(erroItem, "Não foi possível aplicar o preço."));
    if (!item) return falha("Item não encontrado. Recarregue a página.");

    const emMedida = tipoDePreco(item.quantidade) !== "pacote" || (!!item.quantidade && quantidadeEhTamanho(item.quantidade));
    const quantidade = levar !== null ? String(levar) : emMedida ? "1" : item.quantidade;
    const nova = lida.campos;
    // O código de barras era de outra embalagem: não leva este preço para o histórico dela.
    const outra =
      nova.pack_size !== null &&
      item.pack_size != null &&
      (Number(item.pack_size) !== nova.pack_size || item.pack_unit !== nova.pack_unit || (item.pack_count ?? null) !== nova.pack_count);
    const { data, error } = await supabase
      .from("itens_compra")
      .update({ preco, quantidade, ...(nova.pack_size !== null ? nova : {}), ...(outra && item.ean ? { ean: null } : {}) })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível aplicar o preço."));
    if (!data?.length) return falha("Item não encontrado. Recarregue a página.");
    revalidar();
    return OK;
  });
}

// Tamanho de cada pacote vindo do formulário (tam, un, pct). Sem tamanho, os três campos vêm nulos.
type EmbalagemLida =
  | { erro: string }
  | { campos: { pack_size: number | null; pack_unit: string | null; pack_count: number | null } };

function lerEmbalagem(formData: FormData): EmbalagemLida {
  const tamBruto = texto(formData, "tam");
  // Três casas, como a coluna numeric(10,3): arredonda antes de validar, senão 0,0004 passaria aqui e o banco recusaria.
  const lido = lerNumero(tamBruto);
  const tamanho = lido === null ? null : Math.round(lido * 1000) / 1000;
  const unTam = texto(formData, "un");
  if (tamBruto !== "" && (tamanho === null || tamanho < 0.001 || tamanho >= 10_000_000 || !ehUnidade(unTam))) {
    return { erro: "Tamanho da embalagem inválido." };
  }
  // Unidades no pacote (12 rolos): 1 a 999, vazio = 1. Não é a quantidade comprada, que fica em `quantidade`.
  const pacote = lerPacote(texto(formData, "pct"));
  if (pacote === null) return { erro: "Unidades no pacote inválidas: use um número inteiro de 1 a 999." };
  return {
    campos:
      tamanho !== null && ehUnidade(unTam)
        ? { pack_size: tamanho, pack_unit: unTam, pack_count: pacote > 1 ? pacote : null }
        : { pack_size: null, pack_unit: null, pack_count: null },
  };
}

// Bipou no mercado: o produto vai para o carrinho com o preço pago. O que já está na lista (pelo código ou pelo nome)
// é marcado; o que não está entra já no carrinho. O produto (nome e marca do código) fica no catálogo da família, para o próximo bipe reconhecer.
// O preço pago fica no item, e os itens comprados formam o histórico de preço do produto.
export async function biparNoCarrinho(listaId: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const ean = normalizarEan(texto(formData, "ean"));
    const nome = texto(formData, "nome");
    const preco = lerPreco(formData);
    if (!ean) return falha("Código de barras inválido.");
    if (!nome || nome.length > 80) return falha("Dê um nome ao produto (até 80 letras).");
    // `nome` é o do item na lista (o meu: "Leite"); `produto` e `marca` são os do código lido ("Leite Integral Shefa 1 L").
    // Só o catálogo guarda o produto: o nome do item nunca o sobrescreve. Sem `produto` (cliente antigo), vale o `nome`.
    const doFormulario = texto(formData, "produto") !== "";
    const produto = textoParaCatalogo(texto(formData, "produto"), 120) || nome;
    const marca = textoParaCatalogo(texto(formData, "marca"), 80);
    if (preco === "invalido") return falha("Preço inválido.");
    // O preço é o da unidade; a quantidade (2 a 99) só entra no item quando passa de 1. Tamanho de embalagem não é quantidade.
    const qtd = quantidadeDoBipe(texto(formData, "qtd"));
    if (qtd === "invalida") return falha("Quantidade inválida: use um número inteiro de 1 a 99.");
    const comQtd = qtd !== null ? { quantidade: String(qtd) } : {};
    // Tamanho da UNIDADE (400 g), opcional: os dois campos juntos ou nenhum. Fica na compra (histórico fiel) e, abaixo, no
    // catálogo como sugestão. Antes da 0033 as colunas não existem: o item é gravado sem elas (comportamento da Fase 1).
    const lida = lerEmbalagem(formData);
    if ("erro" in lida) return falha(lida.erro);
    const comTam = lida.campos.pack_size !== null ? lida.campos : {};
    const semColunaNova = (e: { code?: string } | null) => !!e && Object.keys(comTam).length > 0 && SEM_COLUNA.includes(e.code ?? "");

    const { data: naLista, error: erroLeitura } = await supabase
      .from("itens_compra")
      .select("id, nome, ean, quantidade, comprado_em")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", listaId)
      .is("arquivado_em", null)
      .returns<{ id: string; nome: string; ean: string | null; quantidade?: string | null; comprado_em?: string | null }[]>();
    if (erroLeitura) return falha(msgErro(erroLeitura, "Não foi possível pôr no carrinho."));
    // O item que a pessoa escolheu (o nome) vale mais que o código. Só cliente antigo, sem `produto`, ainda acha pelo código.
    const existente =
      (naLista ?? []).find((i) => normalizar(i.nome) === normalizar(nome)) ??
      (doFormulario ? undefined : (naLista ?? []).find((i) => i.ean === ean));
    // Já no carrinho com outro produto: atualizar trocaria o preço e o código do que já foi pego (dinheiro some em silêncio).
    if (existente?.comprado_em && existente.ean !== ean) {
      return falha(`"${existente.nome}" já está no carrinho com outro produto. Ajuste a quantidade na ficha do item.`);
    }

    const agora = new Date().toISOString();
    const comPreco = preco !== null ? { preco } : {};
    if (existente) {
      // O preço do bipe é o de uma embalagem: num item que estava "2 kg", ele multiplicaria pelo peso.
      const pacotes = preco !== null && tipoDePreco(existente.quantidade) !== "pacote" ? { quantidade: "1" } : {};
      const atualizar = (extra: object) =>
        supabase
          .from("itens_compra")
          // Item que já estava no carrinho guarda o horário em que foi pego (é dele que sai a ordem das seções).
          .update({ comprado_em: existente.comprado_em ?? agora, ean, ...comPreco, ...pacotes, ...comQtd, ...extra })
          .eq("id", existente.id)
          .eq("household_id", ctx.householdId)
          .is("arquivado_em", null)
          .select("id");
      // O bipe também tira o "Não tinha"/"Depois"; coluna que falta (0033 ou 0038) não impede de pôr no carrinho.
      let { data, error } = await atualizar({ ...comTam, situacao: null });
      if (SEM_COLUNA.includes(error?.code ?? "")) ({ data, error } = await atualizar(comTam));
      if (semColunaNova(error)) ({ data, error } = await atualizar({}));
      if (error) return falha(msgErro(error, "Não foi possível pôr no carrinho."));
      // A outra pessoa pode ter fechado a compra (arquivando o item) entre a leitura e o update.
      if (!data?.length) return falha("Item não encontrado. Recarregue a página.");
    } else {
      const inserir = (extra: object) =>
        supabase.from("itens_compra").insert({
          household_id: ctx.householdId,
          lista_id: listaId,
          nome,
          secao: sugerirSecao(nome),
          created_by: ctx.userId,
          ean,
          comprado_em: agora,
          ...comPreco,
          ...comQtd,
          ...extra,
        });
      let { error } = await inserir(comTam);
      if (semColunaNova(error)) ({ error } = await inserir({}));
      if (error) return falha(msgErro(error, "Não foi possível pôr no carrinho."));
    }

    // Catálogo: só o nome e o último preço; se falhar, o item já está no carrinho e o próximo bipe acha pelo histórico.
    // Lista restrita não alimenta o catálogo da família.
    if (await listaRestrita(supabase, ctx.householdId, listaId)) {
      revalidar();
      return OK;
    }
    const { data: noCatalogo } = await supabase
      .from("products_catalog")
      .select("id")
      .eq("household_id", ctx.householdId)
      .eq("barcode_ean", ean)
      .maybeSingle<{ id: string }>();
    if (noCatalogo) {
      await supabase
        .from("products_catalog")
        .update({
          name: produto,
          // Produto lido do código: nome e marca vão juntos (sem marca, a antiga não fica ao lado do nome novo).
          ...(doFormulario ? { brand: marca || null } : {}),
          ...(preco !== null ? { last_paid_price: preco } : {}),
          updated_at: agora,
        })
        .eq("id", noCatalogo.id)
        .eq("household_id", ctx.householdId);
    } else {
      await supabase.from("products_catalog").insert({
        household_id: ctx.householdId,
        barcode_ean: ean,
        name: produto,
        ...(marca ? { brand: marca } : {}),
        source: "manual",
        created_by: ctx.userId,
        ...(preco !== null ? { last_paid_price: preco } : {}),
      });
    }
    // Sugestão para a próxima compra do mesmo código. À parte, de propósito: sem a 0033 só esta escrita falha, e o
    // produto já está no catálogo pelo que veio acima.
    if (Object.keys(comTam).length > 0) {
      const { error: erroSugestao } = await supabase
        .from("products_catalog")
        .update(comTam)
        .eq("household_id", ctx.householdId)
        .eq("barcode_ean", ean);
      // Sem a 0033 é esperado; qualquer outro erro (permissão, regra) ficaria mudo, então vai para o log do servidor.
      if (erroSugestao && !SEM_COLUNA.includes(erroSugestao.code)) {
        console.error("biparNoCarrinho: sugestão de tamanho no catálogo falhou", erroSugestao.code);
      }
    }
    revalidar();
    return OK;
  });
}

// Marca (no carrinho) ou desmarca (volta a comprar). Item arquivado não volta por aqui.
// `volta`: a marca que o item tinha, para o "Desfazer" devolver (0038).
export async function alternarItem(id: string, comprado: boolean, volta?: "nao_tinha" | "depois" | null): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id) || typeof comprado !== "boolean") return falha("Item inválido.");
    if (volta != null && volta !== "nao_tinha" && volta !== "depois") return falha("Item inválido.");
    const comprado_em = comprado ? new Date().toISOString() : null;
    const marcar = (campos: object) =>
      supabase
        .from("itens_compra")
        .update(campos)
        .eq("id", id)
        .eq("household_id", ctx.householdId)
        .is("arquivado_em", null)
        .select("id");
    // Marcar no carrinho tira o "Não tinha"/"Depois". Sem a 0038 a coluna não existe: marca como antes.
    const situacao = comprado ? null : (volta ?? undefined);
    let { data, error } = await marcar(situacao === undefined ? { comprado_em } : { comprado_em, situacao });
    if (situacao !== undefined && SEM_COLUNA.includes(error?.code ?? "")) ({ data, error } = await marcar({ comprado_em }));
    if (error) return falha(msgErro(error, "Não foi possível atualizar o item."));
    if (!data?.length) return falha("Item não encontrado. Recarregue a página.");
    revalidar();
    return OK;
  });
}

export async function excluirItem(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Item inválido.");
    const { error } = await supabase
      .from("itens_compra")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      // Arquivado é o histórico da compra (preços e vínculo com o gasto): um "Desfazer" atrasado não o apaga.
      .is("arquivado_em", null);
    if (error) return falha(msgErro(error, "Não foi possível excluir o item."));
    revalidar();
    return OK;
  });
}

// Catálogo e despensa são da família inteira: o que se compra numa lista restrita (compartilhada_com não nulo) não vai
// para lá, senão o nome e o preço dos itens apareceriam para quem não pode ver a lista. Sem a lista visível, também não.
async function listaRestrita(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  listaId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("listas_compras")
    .select("compartilhada_com")
    .eq("id", listaId)
    .eq("household_id", householdId)
    .maybeSingle<{ compartilhada_com: string[] | null }>();
  return !data || data.compartilhada_com !== null; // falha fechada: sem ler a lista, trata como restrita
}

// Tira da lista os itens já comprados, mas guarda (arquivado) para as sugestões de itens frequentes.
async function arquivarComprados(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  listaId: string,
  ids?: string[],
) {
  // select("*"): devolve as linhas arquivadas (o total do fechar compra sai delas, atomicamente) e segue
  // funcionando antes da 0013, quando a coluna preco ainda não existe.
  const comprados = supabase
    .from("itens_compra")
    .update({ arquivado_em: new Date().toISOString() })
    .eq("household_id", householdId)
    .eq("lista_id", listaId)
    .not("comprado_em", "is", null)
    .is("arquivado_em", null);
  return (ids ? comprados.in("id", ids.filter(ehUuid)) : comprados)
    .select("*")
    .returns<ItemCompra[]>();
}

// Depois da compra, o catálogo da família guarda o último preço pago de cada EAN (e, do cupom com itens, o nome e a
// unidade). Um update por EAN, em paralelo: dois na mesma linha gravariam um preço ao acaso, então vale o último item
// com ele. Só as colunas que o banco deixa atualizar (0023).
async function atualizarCatalogo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  itens: { ean: string; preco: number; nome?: string; unidade?: string | null }[],
  mercado: string | null,
) {
  const porEan = [...new Map(itens.map((i) => [i.ean, i])).values()];
  const agora = new Date().toISOString();
  const resultados = await Promise.all(
    porEan.map((i) =>
      supabase
        .from("products_catalog")
        .update({
          last_paid_price: i.preco,
          ...(i.nome ? { name: i.nome } : {}),
          ...(i.unidade ? { unit: i.unidade } : {}),
          ...(mercado ? { last_market_name: mercado.slice(0, 80) } : {}),
          updated_at: agora,
        })
        .eq("household_id", householdId)
        .eq("barcode_ean", i.ean),
    ),
  );
  return resultados.find((r) => r.error && !ausenteNoBanco(r.error))?.error ?? null;
}

interface ItemParaDespensa {
  nome: string;
  ean: string | null;
  quantidade: number;
  unidade: string;
}

interface LinhaDaDespensa {
  atual: number;
  mais: number; // quanto a compra soma (ou, no Desfazer, tira)
  criadaEm: string;
}

// Casa os itens da compra com as linhas da despensa (mesmo EAN, ou mesmo nome). O mesmo produto duas vezes na compra
// soma as quantidades; dois grupos podem cair na mesma linha (um pelo EAN, outro pelo nome), então a soma é por linha.
async function casarComDespensa(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  itens: ItemParaDespensa[],
) {
  const linhas = new Map<string, LinhaDaDespensa>();
  const novos: ItemParaDespensa[] = [];
  const grupos = new Map<string, ItemParaDespensa>();
  for (const item of itens) {
    const chave = item.ean || normalizar(item.nome);
    const grupo = grupos.get(chave);
    if (grupo) grupo.quantidade = emCentavos(grupo.quantidade + item.quantidade);
    else grupos.set(chave, { ...item });
  }
  const { data: estoque, error } = await supabase
    .from("pantry_items")
    .select("id, name, barcode_ean, quantity, created_at")
    .eq("household_id", householdId)
    .returns<{ id: string; name: string; barcode_ean: string | null; quantity: number; created_at: string }[]>();
  if (error) return { linhas, novos, error };
  for (const g of grupos.values()) {
    const existente = (estoque ?? []).find(
      (p) => (g.ean && p.barcode_ean === g.ean) || normalizar(p.name) === normalizar(g.nome),
    );
    if (!existente) novos.push(g);
    else {
      const l = linhas.get(existente.id) ?? { atual: Number(existente.quantity), mais: 0, criadaEm: existente.created_at };
      l.mais += g.quantidade;
      linhas.set(existente.id, l);
    }
  }
  return { linhas, novos, error: null };
}

// Desfazer a compra: tira da despensa o que ela somou. A linha que a própria compra criou, e que zeraria, é apagada.
async function retirarDaDespensa(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  itens: ItemParaDespensa[],
  compraEm: string,
) {
  const { linhas, error } = await casarComDespensa(supabase, householdId, itens);
  if (error) return ausenteNoBanco(error) ? null : error;
  const agora = new Date().toISOString();
  const resultados = await Promise.all(
    [...linhas].map(([id, l]) => {
      const resto = Math.max(0, emCentavos(l.atual - l.mais));
      return resto === 0 && Date.parse(l.criadaEm) >= Date.parse(compraEm)
        ? supabase.from("pantry_items").delete().eq("id", id).eq("household_id", householdId)
        : supabase
            .from("pantry_items")
            .update({ quantity: resto, updated_at: agora })
            .eq("id", id)
            .eq("household_id", householdId);
    }),
  );
  return resultados.find((r) => r.error)?.error ?? null;
}

// Soma a compra ao estoque da despensa. O mesmo produto duas vezes na compra (mesmo EAN, ou mesmo nome sem EAN) soma
// as quantidades, em vez de um gravar por cima do outro. Antes da 0023 a tabela não existe: segue sem erro.
async function abastecerDespensa(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ctx: { householdId: string; userId: string },
  itens: ItemParaDespensa[],
) {
  if (itens.length === 0) return null;
  const { linhas: somar, novos, error } = await casarComDespensa(supabase, ctx.householdId, itens);
  if (error) return ausenteNoBanco(error) ? null : error;
  const agora = new Date().toISOString();
  const resultados = await Promise.all([
    ...[...somar].map(([id, l]) =>
      supabase
        .from("pantry_items")
        .update({ quantity: emCentavos(l.atual + l.mais), updated_at: agora })
        .eq("id", id)
        .eq("household_id", ctx.householdId),
    ),
    ...(novos.length
      ? [
          supabase.from("pantry_items").insert(
            novos.map((n) => ({
              household_id: ctx.householdId,
              name: n.nome.slice(0, 80),
              barcode_ean: n.ean,
              quantity: n.quantidade,
              min_quantity: 1,
              unit: n.unidade.slice(0, 20),
              created_by: ctx.userId,
            })),
          ),
        ]
      : []),
  ]);
  return resultados.find((r) => r.error)?.error ?? null;
}

const DESPENSA_FALHOU = "A compra foi lançada, mas a despensa e o catálogo não foram atualizados.";
const ADIADOS_FICARAM = 'A compra foi lançada, mas "Não tinha" e "Depois" continuam marcados. Abra o item para desmarcar.';

// "Não tinha" e "Depois" valem para uma ida ao mercado: fechada a compra, voltam a pendentes (0038). Fica fora de
// fechar_compra de propósito: se falhar, a compra continua fechada e só a marca fica.
async function liberarAdiados(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  listaId: string,
): Promise<string | null> {
  const { error } = await supabase
    .from("itens_compra")
    .update({ situacao: null })
    .eq("household_id", householdId)
    .eq("lista_id", listaId)
    .not("situacao", "is", null);
  return error && !SEM_COLUNA.includes(error.code ?? "") ? ADIADOS_FICARAM : null;
}

// `ids`: só os itens que a pessoa viu (o que a outra marcar no meio-tempo fica no carrinho).
export async function limparComprados(listaId: string, ids?: string[]): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const { error } = await arquivarComprados(supabase, ctx.householdId, listaId, Array.isArray(ids) ? ids : undefined);
    if (error) return falha(msgErro(error, "Não foi possível limpar os itens comprados."));
    revalidar();
    return OK;
  });
}

// Edição rápida direto do card "No Mercado": atualiza quantidade e preço unitário sem reenviar nome e seção.
export async function atualizarPrecoQuantidade(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Item inválido.");
    const quantidade = opcional(formData, "quantidade");
    const preco = lerPreco(formData);
    if (quantidade && quantidade.length > 30) return falha("A quantidade pode ter até 30 caracteres.");
    if (preco === "invalido") return falha("Preço inválido.");

    const { data, error } = await supabase
      .from("itens_compra")
      .update({ quantidade, preco })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível salvar o preço."));
    if (!data?.length) return falha("Item não encontrado. Recarregue a página.");
    revalidar();
    return OK;
  });
}

type Origem =
  | { erro: string }
  | { campos: { data_pagamento: string; status_pagamento: "Pago" | "A Pagar"; conta_id?: string; cartao_id?: string } };

// De onde sai o dinheiro da compra: crédito vai para o cartão e fica a pagar no vencimento da fatura; o resto sai de uma
// conta. Havendo cartão (ou conta) que sirva, escolher é obrigatório; sem nenhum cadastrado, o gasto nasce sem origem.
// O gatilho do banco confere de quem é a conta e o cartão.
async function origemDoDinheiro(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  formData: FormData,
  formaNome: string,
  respType: ResponsavelTipo,
  hoje: string,
): Promise<Origem> {
  const pago = { data_pagamento: hoje, status_pagamento: "Pago" as const };
  if (regraDaForma(formaNome, "Despesa").origem === "cartao") {
    const { data, error } = await supabase
      .from("cartoes")
      .select("id, dia_fechamento, dia_vencimento, resp_type")
      .eq("household_id", householdId)
      .eq("arquivado", false)
      .returns<{ id: string; dia_fechamento: number; dia_vencimento: number; resp_type: ResponsavelTipo }[]>();
    if (error && !ausenteNoBanco(error)) return { erro: "Não foi possível ler os cartões." };
    const servem = (data ?? []).filter((c) => contaServeResp(c, respType));
    const pedido = texto(formData, "cartaoId");
    if (!pedido) return servem.length ? { erro: "Escolha o cartão." } : { campos: pago };
    const cartao = servem.find((c) => c.id === pedido);
    if (!cartao) return { erro: "Cartão inválido." };
    return {
      campos: {
        data_pagamento: vencimentoDaCompra(hoje, cartao.dia_fechamento, cartao.dia_vencimento),
        status_pagamento: "A Pagar",
        cartao_id: cartao.id,
      },
    };
  }
  const { data, error } = await supabase
    .from("contas")
    .select("id, resp_type")
    .eq("household_id", householdId)
    .eq("arquivada", false)
    .returns<{ id: string; resp_type: ResponsavelTipo }[]>();
  if (error && !ausenteNoBanco(error)) return { erro: "Não foi possível ler as contas." };
  const servem = (data ?? []).filter((c) => contaServeResp(c, respType));
  const pedida = texto(formData, "contaId");
  if (!pedida) return servem.length ? { erro: "Escolha a conta de onde saiu." } : { campos: pago };
  if (!servem.some((c) => c.id === pedida)) return { erro: "Conta inválida." };
  return { campos: { ...pago, conta_id: pedida } };
}

const itensDoPedido = (formData: FormData) => [...new Set(formData.getAll("item").map(String).filter(ehUuid))].slice(0, 500);

const JA_FINALIZADA = "Esta compra já foi finalizada. Recarregue a página.";

// Modal "Finalizar Compra": o banco grava o gasto e dá baixa nos itens numa transação só (fechar_compra, 0037), e só nos
// que estavam no carrinho quando o modal abriu. Depois, catálogo e despensa. Devolve o id para o "Desfazer".
export async function finalizarCompraNoMercado(
  listaId: string,
  formData: FormData,
): Promise<ActionResult & { lancamentoId?: string; parecido?: GastoParecido }> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");

    const descricao = texto(formData, "descricao") || "Mercado";
    const valor = emCentavos(numero(formData, "valor"));
    const categoriaId = texto(formData, "categoriaId");
    const formaPagamentoId = texto(formData, "formaPagamentoId");
    const respType = (formData.get("respType") === "member" ? "member" : "casal") as ResponsavelTipo;
    const splitPct = respType === "casal" ? porcentagem(formData.get("splitPct") ?? "50") : null;
    const fornecedor = opcional(formData, "fornecedor");
    const obs = opcional(formData, "obs");
    const comDespensa = formData.get("abastecerDespensa") === "1";
    const restrita = await listaRestrita(supabase, ctx.householdId, listaId);
    const hoje = hojeSP();

    const erroValidacao = validarLancamento({
      data: hoje,
      descricao,
      categoriaId,
      formaPagamentoId,
      tipo: "Despesa",
      respType,
      respMemberId: respType === "member" ? ctx.memberId : null,
      splitPct,
      valor,
      conta: "",
      obs: obs ?? "",
      fornecedor: fornecedor ?? "",
      dataPagamento: hoje,
      statusPagamento: "Pago",
      parcelas: 1,
    });
    if (erroValidacao) return falha(erroValidacao);

    const pagador = resolverPagador({
      campo: formData.get("pago_por"),
      respType,
      tipo: "Despesa",
      membros: ctx.members,
      padrao: ctx.memberId,
    });
    if (!pagador.ok) return falha(pagador.erro);

    const [{ data: categoria }, { data: forma }] = await Promise.all([
      supabase
        .from("categorias")
        .select("nivel1")
        .eq("id", categoriaId)
        .eq("household_id", ctx.householdId)
        .maybeSingle<{ nivel1: string }>(),
      supabase
        .from("formas_pagamento")
        .select("id, nome")
        .eq("id", formaPagamentoId)
        .eq("household_id", ctx.householdId)
        .maybeSingle<{ id: string; nome: string }>(),
    ]);
    if (!categoria || !categoriaServeTipo(categoria.nivel1, "Despesa")) return falha("Categoria inválida.");
    if (!forma) return falha("Forma de pagamento inválida.");

    const itens = itensDoPedido(formData);
    if (itens.length === 0) return falha(JA_FINALIZADA);
    const origem = await origemDoDinheiro(supabase, ctx.householdId, formData, forma.nome, respType, hoje);
    if ("erro" in origem) return falha(origem.erro);

    // A compra pode já estar lançada (cupom lido sem baixa, extrato, à mão): a tela pergunta antes de gravar outra.
    if (formData.get("outraCompra") !== "1") {
      const { parecido, error: erroParecido } = await gastoParecido(supabase, ctx.householdId, valor, hoje, true);
      if (erroParecido) return falha(msgErro(erroParecido, "Não foi possível conferir os gastos recentes."));
      if (parecido) return { ...falha("Já existe um gasto parecido."), parecido };
    }

    const { data: lancamentoId, error } = await supabase.rpc("fechar_compra", {
      p_lista: listaId,
      p_itens: itens,
      p_lancamento: {
        data: hoje,
        descricao,
        categoria_id: categoriaId,
        forma_pagamento_id: formaPagamentoId,
        resp_type: respType,
        resp_member_id: respType === "member" ? ctx.memberId : null,
        split_pct: respType === "casal" ? splitPct : null,
        pago_por: pagador.valor ?? null,
        valor,
        fornecedor: fornecedor || null,
        obs: obs || null,
        ...origem.campos,
      },
    });
    if (error) return falha(msgErro(error, "Não foi possível fechar a compra."));
    // "Descartar": apaga só o que a pessoa viu sobrar e que continua fora do carrinho.
    const sobras = [...new Set(formData.getAll("descartar").map(String).filter(ehUuid))].slice(0, 500);
    const erroSobras = sobras.length
      ? (
          await supabase
            .from("itens_compra")
            .delete()
            .in("id", sobras)
            .eq("household_id", ctx.householdId)
            .eq("lista_id", listaId)
            .is("comprado_em", null)
            .is("arquivado_em", null)
        ).error
      : null;
    const adiados = await liberarAdiados(supabase, ctx.householdId, listaId);
    const aviso = erroSobras ? "A compra foi lançada, mas os itens que sobraram continuam na lista." : adiados;
    const resultado = { ...OK, error: aviso, lancamentoId: String(lancamentoId) };

    revalidar();
    revalidatePath("/lancamentos");
    // Lista restrita não alimenta o catálogo nem a despensa da família.
    if (restrita) return resultado;
    const { data: arquivados, error: erroItens } = await supabase
      .from("itens_compra")
      .select("*")
      .eq("household_id", ctx.householdId)
      .eq("lancamento_id", resultado.lancamentoId)
      .returns<ItemCompra[]>();
    const itensComprados = arquivados ?? [];
    const [erroCatalogo, erroDespensa] = await Promise.all([
      atualizarCatalogo(supabase, ctx.householdId, comEanEPreco(itensComprados), fornecedor),
      comDespensa ? abastecerDespensa(supabase, ctx, itensComprados.map(paraDespensa)) : null,
    ]);
    return erroItens || erroCatalogo || erroDespensa ? { ...resultado, error: [aviso, DESPENSA_FALHOU].filter(Boolean).join(" ") } : resultado;
  });
}

// "Desfazer" do fechamento: os itens voltam ao carrinho e o gasto sai (numa transação, no banco); a despensa devolve o
// que tinha recebido.
export async function desfazerCompra(lancamentoId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(lancamentoId)) return falha("Compra inválida.");
    const { data: gasto } = await supabase
      .from("lancamentos")
      .select("created_at")
      .eq("id", lancamentoId)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{ created_at: string }>();
    const { data, error } = await supabase.rpc("desfazer_compra", { p_lancamento: lancamentoId });
    if (error) return falha(msgErro(error, "Não foi possível desfazer a compra."));
    revalidar();
    revalidatePath("/lancamentos");
    const itens = (data ?? []) as ItemCompra[];
    if (!gasto || itens.length === 0 || (await listaRestrita(supabase, ctx.householdId, itens[0].lista_id))) return OK;
    const erroDespensa = await retirarDaDespensa(supabase, ctx.householdId, itens.map(paraDespensa), gasto.created_at);
    return erroDespensa ? falha("A compra foi desfeita, mas a despensa não foi corrigida.") : OK;
  });
}

// O catálogo guarda o preço de um pacote: o de kg/l não entra.
const comEanEPreco = (itens: ItemCompra[]) =>
  itens.flatMap((i) => (i.ean && i.preco != null && tipoDePreco(i.quantidade) === "pacote" ? [{ ean: i.ean, preco: i.preco }] : []));

const paraDespensa = (i: ItemCompra): ItemParaDespensa => ({
  nome: i.nome,
  ean: i.ean ?? null,
  quantidade: multiplicadorQuantidade(i.quantidade),
  unidade: extrairUnidadeItem(i.quantidade),
});


// Quick Add em linguagem natural ("2 Leite Integral 5,90", "3kg Frango"): extrai quantidade, nome e preço,
// puxa preço/unidade do catálogo da família ou histórico quando ausentes e devolve os IDs para o Desfazer.
export async function adicionarItemNatural(
  listaId: string,
  entradaBruta: string,
  eanOpcional?: string,
  // "perguntar": item igual ou parecido já na lista volta como `parecido`, sem gravar. "separado": grava assim mesmo.
  modo?: "perguntar" | "separado",
): Promise<ActionResult & { ids?: string[]; nomes?: string[]; parecido?: ItemParecido }> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");

    const partes = separarItens(entradaBruta);
    if (partes.length === 0) return falha("Digite ao menos um item.");
    if (partes.length > 100) return falha("Até 100 itens de uma vez.");

    const interpretados = partes.map(interpretarItemCompra);
    if (interpretados.some((i) => !i.nome || i.nome.length > 80)) {
      return falha("Cada item deve ter de 1 a 80 caracteres.");
    }

    const listasFamilia = await listasDaFamilia(supabase, ctx.householdId);
    const [{ data: naLista, error: erroLeitura }, { data: catalogo }, { data: historico }] = await Promise.all([
      supabase
        .from("itens_compra")
        .select("id, nome, quantidade, comprado_em, situacao")
        .eq("household_id", ctx.householdId)
        .eq("lista_id", listaId)
        .is("arquivado_em", null)
        .returns<{ id: string; nome: string; quantidade: string | null; comprado_em?: string | null; situacao?: string | null }[]>(),
      supabase
        .from("products_catalog")
        .select("barcode_ean, name, unit, last_paid_price, category")
        .eq("household_id", ctx.householdId)
        .limit(300)
        .returns<{ barcode_ean: string; name: string; unit: string | null; last_paid_price: number | null; category: string | null }[]>(),
      supabase
        .from("itens_compra")
        .select("nome, preco, quantidade")
        .eq("household_id", ctx.householdId)
        .in("lista_id", listasFamilia)
        .not("preco", "is", null)
        .order("created_at", { ascending: false })
        .limit(400)
        .returns<{ nome: string; preco: number | null; quantidade?: string | null }[]>(),
    ]);
    if (erroLeitura) return falha(msgErro(erroLeitura, "Não foi possível adicionar o item."));

    // Um item por vez (colar vários continua pulando os repetidos).
    const um = interpretados.length === 1 ? interpretados[0] : null;
    const igual = um && modo === "perguntar" ? (naLista ?? []).find((i) => ehMesmoProduto(i.nome, um.nome)) : undefined;
    if (um && igual) {
      return {
        ...OK,
        parecido: {
          id: igual.id,
          nome: igual.nome,
          quantidade: igual.quantidade,
          acrescimo: um.quantidade,
          preco: um.preco,
          marcado: igual.comprado_em ? "no carrinho" : igual.situacao ? "deixado de lado" : null,
          // Somar em item já pego ou deixado de lado esconderia o pedido novo.
          soma: igual.comprado_em || igual.situacao ? null : somarQuantidades(igual.quantidade, um.quantidade),
        },
      };
    }

    const vistos = new Set(modo === "separado" && um ? [] : (naLista ?? []).map((i) => normalizar(i.nome)));
    const novos = interpretados.filter((item) => {
      const chave = normalizar(item.nome);
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
  });
  if (novos.length === 0) {
    return falha(
      interpretados.length === 1 ? `"${interpretados[0].nome}" já está na lista.` : "Esses itens já estão na lista.",
    );
  }

  const eanLimpo = eanOpcional ? normalizarEan(eanOpcional) : null;
  const linhas = novos.map((item) => {
    const doCat = (catalogo ?? []).find(
      (c) => (eanLimpo && c.barcode_ean === eanLimpo) || normalizar(c.name) === normalizar(item.nome),
    );
    const quantidade = item.quantidade ?? doCat?.unit ?? null;
    // O catálogo guarda o preço de um pacote: item por kg/l só reaproveita preço por kg/l do histórico.
    const tipo = tipoDePreco(quantidade);
    const preco =
      item.preco ?? (tipo === "pacote" ? doCat?.last_paid_price : null) ?? ultimoPreco(historico ?? [], item.nome, tipo);
    const secao =
      item.secao !== "Outros"
        ? item.secao
        : doCat?.category
          ? sugerirSecao(`${item.nome} ${doCat.category}`)
          : item.secao;
    return {
      household_id: ctx.householdId,
      lista_id: listaId,
      nome: item.nome,
      quantidade,
      secao,
      created_by: ctx.userId,
      ...(preco != null && precoValido(Number(preco)) ? { preco: Number(preco) } : {}),
      ...(novos.length === 1 && (eanLimpo ?? doCat?.barcode_ean) ? { ean: eanLimpo ?? doCat?.barcode_ean } : {}),
    };
  });

  const { data: inseridos, error } = await supabase
    .from("itens_compra")
    .insert(linhas)
    .select("id")
    .returns<{ id: string }[]>();
  if (error) return falha(msgErro(error, "Não foi possível adicionar o item."));
  revalidar();
  return { ...OK, ids: (inseridos ?? []).map((i) => i.id), nomes: novos.map((n) => n.nome) };
  });
}


type Cliente = Awaited<ReturnType<typeof createClient>>;

export interface GastoParecido {
  id: string;
  valor: number;
  data: string;
  descricao: string;
  // Veio do extrato do banco: não recebe o cupom (a chave dele é o que impede importar de novo).
  importado: boolean;
}

export interface CupomLido {
  valor: number;
  // Carrinho que pode receber a baixa (a pessoa confirma). Null = nenhuma lista da família com item no carrinho.
  lista: { id: string; nome: string; itens: string[] } | null;
  // Gasto já lançado que parece ser este cupom: a tela pergunta "Anexar a este?".
  parecido: GastoParecido | null;
  // A nota não trouxe o total: o valor é o do carrinho, então só dá para lançar com a baixa.
  valorDoCarrinho: boolean;
  // "Quem pagou?"
  membros: { id: string; nome: string }[];
  meuMembroId: string;
}

// Lê a chave do cupom e barra o que já foi lançado. Sem a chave de 44 dígitos não há como saber se o cupom é repetido.
async function conferirCupom(supabase: Cliente, householdId: string, cupomTexto: string) {
  const nfc = extrairDadosNFCe(cupomTexto);
  if (!nfc.valido) {
    return { erro: "Não reconhecemos este QR Code ou chave de NFC-e. Cole a URL completa ou os 44 dígitos." };
  }
  if (!nfc.chaveAcesso) {
    return { erro: "O QR Code não trouxe a chave de acesso do cupom. Cole a URL completa ou os 44 dígitos da chave." };
  }
  // O índice único é por pessoa (household, created_by, import_chave): o mesmo cupom lido pelo outro passaria.
  const { data: jaLancado } = await supabase
    .from("lancamentos")
    .select("id")
    .eq("household_id", householdId)
    .eq("import_chave", `nfce:${nfc.chaveAcesso}`)
    .limit(1);
  if (jaLancado?.length) return { erro: "Esse cupom já foi lançado." };
  return { nfc, chave: `nfce:${nfc.chaveAcesso}` };
}

const noCarrinhoDe = (supabase: Cliente, householdId: string, listaIds: string[]) =>
  supabase
    .from("itens_compra")
    .select("*")
    .eq("household_id", householdId)
    .in("lista_id", listaIds)
    .not("comprado_em", "is", null)
    .is("arquivado_em", null)
    .returns<ItemCompra[]>();

// Gasto de ontem a amanhã, com diferença de até R$ 2 ou 3% (inclusive o importado do extrato): provavelmente a mesma
// compra. Ao ler um cupom, os gastos de outro cupom ficam de fora (`comCupom` falso): são outra compra.
async function gastoParecido(supabase: Cliente, householdId: string, valor: number, hoje: string, comCupom = false) {
  const dia = (n: number) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from("lancamentos")
    .select("id, valor, data, descricao, import_chave")
    .eq("household_id", householdId)
    .eq("tipo", "Despesa")
    .is("parcela_grupo_id", null)
    .gte("data", dia(-1))
    .lte("data", dia(1))
    .returns<(Omit<GastoParecido, "importado"> & { import_chave?: string | null })[]>();
  const folga = Math.max(2, valor * 0.03);
  const perto = (data ?? [])
    .filter((l) => (comCupom || !l.import_chave?.startsWith("nfce:")) && Math.abs(l.valor - valor) <= folga)
    .sort((a, b) => Math.abs(a.valor - valor) - Math.abs(b.valor - valor));
  const [p] = perto;
  const parecido: GastoParecido | null = p
    ? { id: p.id, valor: p.valor, data: p.data, descricao: p.descricao, importado: Boolean(p.import_chave) }
    : null;
  return { parecido, error };
}

// Sem o total da nota, a soma da lista só vale completa: um item sem preço subestimaria o gasto.
function valorDoCupom(valorTotal: number | undefined | null, itens: ItemCompra[]): { valor: number } | { erro: string } {
  const valor = emCentavos(valorTotal && valorTotal > 0 ? valorTotal : (totalSeTodosComPreco(itens) ?? 0));
  if (!(valor > 0)) {
    return { erro: "O QR Code não trouxe o valor total e o carrinho não tem o preço de todos os itens. Informe o valor no fechamento." };
  }
  return valor >= VALOR_MAXIMO ? { erro: "Valor acima do limite." } : { valor };
}

// 1º passo do cupom: só lê. A pessoa confirma o pagamento, se dá baixa na lista e, se já há um gasto parecido, se anexa.
export async function lerCupom(cupomTexto: string): Promise<ActionResult & { cupom?: CupomLido }> {
  return comContexto(async (ctx, supabase) => {
    const lido = await conferirCupom(supabase, ctx.householdId, cupomTexto);
    if (!lido.nfc) return falha(lido.erro);

    const { data: listas, error: erroListas } = await supabase
      .from("listas_compras")
      .select("id, nome, compartilhada_com")
      .eq("household_id", ctx.householdId)
      .order("created_at")
      .returns<{ id: string; nome: string; compartilhada_com: string[] | null }[]>();
    if (erroListas) return falha(msgErro(erroListas, "Não foi possível ler o cupom fiscal."));
    // Só listas da família são oferecidas (a restrita se fecha na própria tela dela).
    const daFamilia = (listas ?? []).filter((l) => l.compartilhada_com === null);
    let comprados: ItemCompra[] = [];
    if (daFamilia.length) {
      const { data, error } = await noCarrinhoDe(supabase, ctx.householdId, daFamilia.map((l) => l.id));
      if (error) return falha(msgErro(error, "Não foi possível ler os itens da lista."));
      comprados = data ?? [];
    }
    const alvo = daFamilia.find((l) => comprados.some((i) => i.lista_id === l.id));
    const itens = alvo ? comprados.filter((i) => i.lista_id === alvo.id) : [];

    const valor = valorDoCupom(lido.nfc.valorTotal, itens);
    if ("erro" in valor) return falha(valor.erro);
    const { parecido, error } = await gastoParecido(supabase, ctx.householdId, valor.valor, hojeSP());
    if (error) return falha(msgErro(error, "Não foi possível conferir os gastos recentes."));
    return {
      ...OK,
      cupom: {
        valor: valor.valor,
        lista: alvo ? { id: alvo.id, nome: alvo.nome, itens: itens.map((i) => i.id) } : null,
        parecido,
        valorDoCarrinho: !(lido.nfc.valorTotal && lido.nfc.valorTotal > 0),
        membros: ctx.members.map((m) => ({ id: m.id, nome: m.profiles?.display_name ?? "Alguém" })),
        meuMembroId: ctx.memberId,
      },
    };
  });
}

// "Anexar a este?": o cupom vai para o gasto que já existe (a chave impede lançá-lo de novo). Nenhum gasto é criado.
export async function anexarCupom(cupomTexto: string, lancamentoId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(lancamentoId)) return falha("Lançamento inválido.");
    const lido = await conferirCupom(supabase, ctx.householdId, cupomTexto);
    if (!lido.nfc) return falha(lido.erro);
    const { data, error } = await supabase
      .from("lancamentos")
      .update({ import_chave: lido.chave })
      .eq("id", lancamentoId)
      .eq("household_id", ctx.householdId)
      .is("import_chave", null)
      .select("id");
    if (error?.code === "23505") return falha("Esse cupom já foi lançado.");
    if (error) return falha(msgErro(error, "Não foi possível anexar o cupom."));
    if (!data?.length) return falha("Esse gasto mudou. Leia o cupom de novo.");
    revalidatePath("/lancamentos");
    return OK;
  });
}

// 2º passo do cupom: grava o gasto (valor = total da nota) com a forma escolhida. Se a pessoa confirmou a lista, o gasto
// e a baixa saem juntos (fechar_compra); senão a lista não é tocada. A chave vai em `import_chave`. Devolve o id para o
// "Desfazer".
export async function processarCupomAutomatico(
  cupomTexto: string,
  formData: FormData,
): Promise<ActionResult & { lancamentoId?: string; valor?: number; baixouLista?: boolean }> {
  return comContexto(async (ctx, supabase) => {
    const lido = await conferirCupom(supabase, ctx.householdId, cupomTexto);
    if (!lido.nfc) return falha(lido.erro);
    const { nfc, chave } = lido;
    const listaId = texto(formData, "listaId");
    if (listaId && !ehUuid(listaId)) return falha("Lista inválida.");
    const formaPagamentoId = texto(formData, "formaPagamentoId");
    if (!ehUuid(formaPagamentoId)) return falha("Forma de pagamento inválida.");

    const [resCategorias, resForma, resListas] = await Promise.all([
      supabase
        .from("categorias")
        .select("id, nome, nivel1")
        .eq("household_id", ctx.householdId)
        .returns<{ id: string; nome: string; nivel1: string }[]>(),
      supabase
        .from("formas_pagamento")
        .select("id, nome")
        .eq("id", formaPagamentoId)
        .eq("household_id", ctx.householdId)
        .maybeSingle<{ id: string; nome: string }>(),
      supabase
        .from("listas_compras")
        .select("id, nome, compartilhada_com")
        .eq("household_id", ctx.householdId)
        .returns<{ id: string; nome: string; compartilhada_com: string[] | null }[]>(),
    ]);
    const erroLeitura = resCategorias.error ?? resForma.error ?? resListas.error;
    if (erroLeitura) return falha(msgErro(erroLeitura, "Não foi possível lançar o cupom fiscal."));
    const catsDespesa = (resCategorias.data ?? []).filter((c) => categoriaServeTipo(c.nivel1, "Despesa"));
    const catId = categoriaDoMercado(catsDespesa) ?? catsDespesa[0]?.id;
    if (!resForma.data) return falha("Forma de pagamento inválida.");
    if (!catId) return falha("Cadastre ao menos uma categoria para lançar o cupom.");

    // Lista pedida e não encontrada (apagada, de outra família, invisível): não cai em outra lista.
    const listaAlvo = listaId ? (resListas.data ?? []).find((l) => l.id === listaId) : undefined;
    if (listaId && !listaAlvo) return falha("Lista inválida.");
    // Lista restrita: nada vai para o catálogo/despensa da família e o gasto nasce só de quem lançou.
    const restrita = listaAlvo ? listaAlvo.compartilhada_com !== null : false;

    let comprados: ItemCompra[] = [];
    if (listaAlvo) {
      const { data, error } = await noCarrinhoDe(supabase, ctx.householdId, [listaAlvo.id]);
      if (error) return falha(msgErro(error, "Não foi possível ler os itens da lista."));
      const pedidos = new Set(itensDoPedido(formData));
      comprados = (data ?? []).filter((i) => pedidos.has(i.id));
      if (comprados.length === 0) return falha(JA_FINALIZADA);
      if (comprados.length !== pedidos.size) return falha("O carrinho mudou. Leia o cupom de novo.");
    }

    const valor = valorDoCupom(nfc.valorTotal, comprados);
    if ("erro" in valor) return falha(valor.erro);
    const valorFinal = valor.valor;

    const hoje = hojeSP();
    if (formData.get("outraCompra") !== "1") {
      const { parecido, error } = await gastoParecido(supabase, ctx.householdId, valorFinal, hoje);
      if (error) return falha(msgErro(error, "Não foi possível conferir os gastos recentes."));
      if (parecido) return falha("Já existe um gasto parecido. Leia o cupom de novo para decidir.");
    }

    const emCasal = ctx.members.length > 1 && !restrita;
    const respType: ResponsavelTipo = emCasal ? "casal" : "member";
    const pagador = resolverPagador({
      campo: formData.get("pago_por"),
      respType,
      tipo: "Despesa",
      membros: ctx.members,
      padrao: ctx.memberId,
    });
    if (!pagador.ok) return falha(pagador.erro);
    const origem = await origemDoDinheiro(supabase, ctx.householdId, formData, resForma.data.nome, respType, hoje);
    if ("erro" in origem) return falha(origem.erro);

    const gasto = {
      data: hoje,
      // O lançamento é do casal: o nome de uma lista que só algumas pessoas veem não vai nele.
      descricao: (listaAlvo?.compartilhada_com === null ? listaAlvo.nome : null) ?? "Mercado (NFC-e)",
      categoria_id: catId,
      forma_pagamento_id: formaPagamentoId,
      resp_type: respType,
      resp_member_id: emCasal ? null : ctx.memberId,
      split_pct: emCasal ? 50 : null,
      pago_por: pagador.valor ?? null,
      valor: valorFinal,
      obs: `Cupom NFC-e ${nfc.estado ?? "BR"} · Chave final ${chave.slice(-8)}`,
      import_chave: chave,
      ...origem.campos,
    };
    const { data: gravado, error: erroGasto } = listaAlvo
      ? await supabase.rpc("fechar_compra", { p_lista: listaAlvo.id, p_itens: comprados.map((i) => i.id), p_lancamento: gasto })
      : await supabase
          .from("lancamentos")
          .insert({ household_id: ctx.householdId, tipo: "Despesa", created_by: ctx.userId, ...gasto })
          .select("id")
          .single<{ id: string }>();
    if (erroGasto?.code === "23505") return falha("Esse cupom já foi lançado.");
    const lancamentoId = listaAlvo ? (gravado as string | null) : (gravado as { id: string } | null)?.id;
    if (erroGasto || !lancamentoId) {
      const padrao = "Não foi possível lançar o cupom fiscal.";
      return falha(erroGasto ? msgErro(erroGasto, padrao) : padrao);
    }

    const aviso = listaAlvo ? await liberarAdiados(supabase, ctx.householdId, listaAlvo.id) : null;
    revalidar();
    revalidatePath("/lancamentos");
    const resultado = { ...OK, error: aviso, lancamentoId, valor: valorFinal, baixouLista: Boolean(listaAlvo) };
    if (restrita) return resultado;
    const arquivados = comprados;

    // Da nota com itens (XML), o que não está na lista também entra na despensa; o que está, conta uma vez só.
    const daNota = (nfc.itens ?? []).filter(
      (n) => !arquivados.some((i) => (n.ean && i.ean === n.ean) || normalizar(i.nome) === normalizar(n.nome)),
    );
    const comEan = (nfc.itens ?? []).flatMap((n) => (n.ean ? [{ ...n, ean: n.ean }] : []));
    // Produto da nota que o catálogo ainda não tem: cria (ON CONFLICT DO NOTHING só pede a permissão de insert; o
    // upsert comum tentava atualizar colunas sem permissão e falhava calado). Nome, unidade e preço vão no update.
    const { error: erroNovos } = comEan.length
      ? await supabase.from("products_catalog").upsert(
          comEan.map((n) => ({
            household_id: ctx.householdId,
            barcode_ean: n.ean,
            name: n.nome,
            unit: n.unidade ?? null,
            source: "nfce",
            created_by: ctx.userId,
          })),
          { onConflict: "household_id,barcode_ean", ignoreDuplicates: true },
        )
      : { error: null };
    const [erroCatalogo, erroDespensa] = await Promise.all([
      atualizarCatalogo(
        supabase,
        ctx.householdId,
        [
          ...comEanEPreco(arquivados),
          ...comEan.map((n) => ({ ean: n.ean, preco: n.precoUnitario, nome: n.nome, unidade: n.unidade })),
        ],
        nfc.fornecedor ?? null,
      ),
      abastecerDespensa(supabase, ctx, [
        ...arquivados.map(paraDespensa),
        ...daNota.map((n) => ({
          nome: n.nome,
          ean: n.ean ?? null,
          quantidade: n.quantidade > 0 ? n.quantidade : 1,
          unidade: n.unidade || "un",
        })),
      ]),
    ]);
    if ((erroNovos && !ausenteNoBanco(erroNovos)) || erroCatalogo || erroDespensa) {
      return { ...resultado, error: [aviso, DESPENSA_FALHOU].filter(Boolean).join(" ") };
    }
    return resultado;
  });
}

// "Somar à quantidade" do item que já está na lista. Só grava se ele segue pendente e com a quantidade que a
// pergunta mostrou (a outra pessoa pode ter mexido). O preço digitado agora vale; sem ele, fica o que estava.
export async function somarAoItem(
  id: string,
  pedido: { vista: string | null; acrescimo: string | null; preco: number | null },
): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Item inválido.");
    const { vista, acrescimo, preco } = pedido;
    if (preco !== null && !precoValido(preco)) return falha("Preço inválido.");
    const falhou = "Não foi possível somar ao item.";
    const mudou = "O item mudou enquanto isso. Adicione de novo.";
    const { data: item, error: erroLeitura } = await supabase
      .from("itens_compra")
      .select("quantidade, comprado_em, situacao")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .maybeSingle<{ quantidade: string | null; comprado_em: string | null; situacao?: string | null }>();
    if (erroLeitura) return falha(msgErro(erroLeitura, falhou));
    if (!item) return falha("Item não encontrado. Recarregue a página.");
    if (item.quantidade !== vista || item.comprado_em || item.situacao) return falha(mudou);
    const quantidade = somarQuantidades(item.quantidade, acrescimo);
    if (!quantidade) return falha("Essas quantidades não se somam. Adicione separado.");

    const mudanca = supabase
      .from("itens_compra")
      .update({ quantidade, ...(preco !== null ? { preco } : {}) })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .is("comprado_em", null);
    const { data, error } = await (
      item.quantidade === null ? mudanca.is("quantidade", null) : mudanca.eq("quantidade", item.quantidade)
    ).select("id");
    if (error) return falha(msgErro(error, falhou));
    if (!data?.length) return falha(mudou);
    revalidar();
    return OK;
  });
}
