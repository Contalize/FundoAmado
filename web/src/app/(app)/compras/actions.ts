"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import {
  categoriaDoMercado,
  ehSecao,
  extrairUnidadeItem,
  interpretarItemCompra,
  multiplicadorQuantidade,
  normalizar,
  precoValido,
  quantidadeDoBipe,
  separarItens,
  sugerirSecao,
  totalSeTodosComPreco,
  ultimaCompra,
  ultimoPreco,
} from "@/lib/compras";
import type { ItemCompra, ResponsavelTipo } from "@/lib/supabase/types";
import { ausenteNoBanco, listasDaFamilia } from "@/lib/consulta";
import { msgErro } from "@/lib/erros";
import { ehUuid, numero, opcional, porcentagem, texto, VALOR_MAXIMO } from "@/lib/form";
import { categoriaServeTipo, ehCredito, validarLancamento } from "@/lib/lancamentos";
import { resolverPagador } from "@/lib/pagador";
import { hojeSP } from "@/lib/periodo";
import { ehUnidade, lerNumero, lerPacote } from "@/lib/embalagem";
import { normalizarEan } from "@/lib/produtos";
import { extrairDadosNFCe } from "@/lib/cupom";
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

export async function criarLista(formData: FormData): Promise<ActionResult> {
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

    const { error } = await supabase
      .from("listas_compras")
      .insert({ household_id: ctx.householdId, nome, created_by: ctx.userId, compartilhada_com: compartilhadaCom });
    if (error) {
      return falha(error.code === "23505" ? "Já existe uma lista com esse nome." : msgErro(error, "Não foi possível criar a lista."));
    }
    revalidar();
    return OK;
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
    let historico: { nome: string; preco: number | null }[] = [];
    if (precoInformado === null) {
      const { data } = await supabase
        .from("itens_compra")
        .select("nome, preco")
        .eq("household_id", ctx.householdId)
        .in("lista_id", await listasDaFamilia(supabase, ctx.householdId))
        .not("preco", "is", null)
        .order("created_at", { ascending: false })
        .limit(400)
        .returns<{ nome: string; preco: number | null }[]>();
      historico = data ?? [];
    }

    const { error } = await supabase.from("itens_compra").insert(
      novos.map((nome) => {
        const preco = precoInformado ?? ultimoPreco(historico, nome);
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

    const { data: atual, error: erroItem } = await supabase
      .from("itens_compra")
      .select("lista_id")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .maybeSingle<{ lista_id: string }>();
    if (erroItem) return falha(msgErro(erroItem, "Não foi possível salvar o item."));
    if (!atual) return falha("Item não encontrado. Recarregue a página.");

    const { data: outros, error: erroOutros } = await supabase
      .from("itens_compra")
      .select("nome")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", atual.lista_id)
      .is("arquivado_em", null)
      .neq("id", id)
      .returns<{ nome: string }[]>();
    if (erroOutros) return falha(msgErro(erroOutros, "Não foi possível salvar o item."));
    if (outros?.some((i) => normalizar(i.nome) === normalizar(nome))) {
      return falha(`"${nome}" já está na lista.`);
    }

    const { data, error } = await supabase
      .from("itens_compra")
      .update({ nome, quantidade, secao, preco })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível salvar o item."));
    // Outra pessoa pode ter limpado ou excluído o item entre a leitura e o update.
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
      })),
    );
    if (error) return falha(msgErro(error, "Não foi possível repetir a compra."));
    revalidar();
    return OK;
  });
}

// Bipou no mercado: o produto vai para o carrinho com o preço pago. O que já está na lista (pelo código ou pelo nome)
// é marcado; o que não está entra já no carrinho. O nome fica no catálogo da família, para o próximo bipe reconhecer.
// O preço pago fica no item, e os itens comprados formam o histórico de preço do produto.
export async function biparNoCarrinho(listaId: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const ean = normalizarEan(texto(formData, "ean"));
    const nome = texto(formData, "nome");
    const preco = lerPreco(formData);
    if (!ean) return falha("Código de barras inválido.");
    if (!nome || nome.length > 80) return falha("Dê um nome ao produto (até 80 letras).");
    if (preco === "invalido") return falha("Preço inválido.");
    // O preço é o da unidade; a quantidade (2 a 99) só entra no item quando passa de 1. Tamanho de embalagem não é quantidade.
    const qtd = quantidadeDoBipe(texto(formData, "qtd"));
    if (qtd === "invalida") return falha("Quantidade inválida: use um número inteiro de 1 a 99.");
    const comQtd = qtd !== null ? { quantidade: String(qtd) } : {};
    // Tamanho da UNIDADE (400 g), opcional: os dois campos juntos ou nenhum. Fica na compra (histórico fiel) e, abaixo, no
    // catálogo como sugestão. Antes da 0033 as colunas não existem: o item é gravado sem elas (comportamento da Fase 1).
    const tamBruto = texto(formData, "tam");
    // Três casas, como a coluna numeric(10,3): arredonda antes de validar, senão 0,0004 passaria aqui e o banco recusaria.
    const lido = lerNumero(tamBruto);
    const tamanho = lido === null ? null : Math.round(lido * 1000) / 1000;
    const unTam = texto(formData, "un");
    if (tamBruto !== "" && (tamanho === null || tamanho < 0.001 || tamanho >= 10_000_000 || !ehUnidade(unTam))) {
      return falha("Tamanho da embalagem inválido.");
    }
    // Unidades no pacote (12 rolos): 1 a 999, vazio = 1. Não é a quantidade comprada (qtd), que fica em `quantidade`.
    const pacote = lerPacote(texto(formData, "pct"));
    if (pacote === null) return falha("Unidades no pacote inválidas: use um número inteiro de 1 a 999.");
    const comTam =
      tamanho !== null && ehUnidade(unTam)
        ? { pack_size: tamanho, pack_unit: unTam, pack_count: pacote > 1 ? pacote : null }
        : {};
    const semColunaNova = (e: { code?: string } | null) => !!e && Object.keys(comTam).length > 0 && SEM_COLUNA.includes(e.code ?? "");

    const { data: naLista, error: erroLeitura } = await supabase
      .from("itens_compra")
      .select("id, nome, ean")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", listaId)
      .is("arquivado_em", null)
      .returns<{ id: string; nome: string; ean: string | null }[]>();
    if (erroLeitura) return falha(msgErro(erroLeitura, "Não foi possível pôr no carrinho."));
    const existente =
      (naLista ?? []).find((i) => i.ean === ean) ?? (naLista ?? []).find((i) => normalizar(i.nome) === normalizar(nome));

    const agora = new Date().toISOString();
    const comPreco = preco !== null ? { preco } : {};
    if (existente) {
      const atualizar = (extra: object) =>
        supabase
          .from("itens_compra")
          .update({ comprado_em: agora, ean, ...comPreco, ...comQtd, ...extra })
          .eq("id", existente.id)
          .eq("household_id", ctx.householdId)
          .is("arquivado_em", null)
          .select("id");
      let { data, error } = await atualizar(comTam);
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
        .update({ name: nome, ...(preco !== null ? { last_paid_price: preco } : {}), updated_at: agora })
        .eq("id", noCatalogo.id)
        .eq("household_id", ctx.householdId);
    } else {
      await supabase.from("products_catalog").insert({
        household_id: ctx.householdId,
        barcode_ean: ean,
        name: nome,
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
export async function alternarItem(id: string, comprado: boolean): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id) || typeof comprado !== "boolean") return falha("Item inválido.");
    const { data, error } = await supabase
      .from("itens_compra")
      .update({ comprado_em: comprado ? new Date().toISOString() : null })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .select("id");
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
      .eq("household_id", ctx.householdId);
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
) {
  // select("*"): devolve as linhas arquivadas (o total do fechar compra sai delas, atomicamente) e segue
  // funcionando antes da 0013, quando a coluna preco ainda não existe.
  return supabase
    .from("itens_compra")
    .update({ arquivado_em: new Date().toISOString() })
    .eq("household_id", householdId)
    .eq("lista_id", listaId)
    .not("comprado_em", "is", null)
    .is("arquivado_em", null)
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

// Soma a compra ao estoque da despensa. O mesmo produto duas vezes na compra (mesmo EAN, ou mesmo nome sem EAN) soma
// as quantidades, em vez de um gravar por cima do outro. Antes da 0023 a tabela não existe: segue sem erro.
async function abastecerDespensa(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ctx: { householdId: string; userId: string },
  itens: ItemParaDespensa[],
) {
  const grupos = new Map<string, ItemParaDespensa>();
  for (const item of itens) {
    const chave = item.ean || normalizar(item.nome);
    const grupo = grupos.get(chave);
    if (grupo) grupo.quantidade = emCentavos(grupo.quantidade + item.quantidade);
    else grupos.set(chave, { ...item });
  }
  if (grupos.size === 0) return null;

  const { data: estoque, error } = await supabase
    .from("pantry_items")
    .select("id, name, barcode_ean, quantity")
    .eq("household_id", ctx.householdId)
    .returns<{ id: string; name: string; barcode_ean: string | null; quantity: number }[]>();
  if (error) return ausenteNoBanco(error) ? null : error;

  // Dois grupos podem cair na mesma linha (um pelo EAN, outro pelo nome): a soma é por linha.
  const somar = new Map<string, { atual: number; mais: number }>();
  const novos: ItemParaDespensa[] = [];
  for (const g of grupos.values()) {
    const existente = (estoque ?? []).find(
      (p) => (g.ean && p.barcode_ean === g.ean) || normalizar(p.name) === normalizar(g.nome),
    );
    if (!existente) novos.push(g);
    else {
      const s = somar.get(existente.id) ?? { atual: Number(existente.quantity), mais: 0 };
      s.mais += g.quantidade;
      somar.set(existente.id, s);
    }
  }
  const agora = new Date().toISOString();
  const resultados = await Promise.all([
    ...[...somar].map(([id, s]) =>
      supabase
        .from("pantry_items")
        .update({ quantity: emCentavos(s.atual + s.mais), updated_at: agora })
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

export async function limparComprados(listaId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const { error } = await arquivarComprados(supabase, ctx.householdId, listaId);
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

// Modal "Finalizar Compra": arquiva os itens comprados, atualiza ultimo_preco no catálogo da família,
// abastece a despensa (se marcado) e cria o lançamento financeiro dividido no módulo de finanças.
export async function finalizarCompraNoMercado(listaId: string, formData: FormData): Promise<ActionResult> {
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
        .select("id")
        .eq("id", formaPagamentoId)
        .eq("household_id", ctx.householdId)
        .maybeSingle(),
    ]);
    if (!categoria || !categoriaServeTipo(categoria.nivel1, "Despesa")) return falha("Categoria inválida.");
    if (!forma) return falha("Forma de pagamento inválida.");

    // O gasto primeiro: se ele falhar, a lista fica como estava (antes os itens sumiam sem virar gasto).
    const { data: lancamento, error: erroLancamento } = await supabase
      .from("lancamentos")
      .insert({
        household_id: ctx.householdId,
        data: hoje,
        data_pagamento: hoje,
        descricao,
        categoria_id: categoriaId,
        forma_pagamento_id: formaPagamentoId,
        tipo: "Despesa",
        resp_type: respType,
        resp_member_id: respType === "member" ? ctx.memberId : null,
        split_pct: respType === "casal" ? splitPct : null,
        pago_por: pagador.valor ?? null,
        valor,
        status_pagamento: "Pago",
        fornecedor: fornecedor || null,
        obs: obs || null,
        created_by: ctx.userId,
      })
      .select("id")
      .single<{ id: string }>();
    if (erroLancamento) return falha(msgErro(erroLancamento, "Não foi possível registrar o gasto da compra."));

    const { data: arquivados, error: erroArquivo } = await arquivarComprados(supabase, ctx.householdId, listaId);
    const itensComprados = arquivados ?? [];
    // Sem item arquivado = a compra já foi finalizada (por outra tela, ou pelo outro ao mesmo tempo): o modal só
    // aparece com itens no carrinho. Nos dois casos o gasto recém-gravado sai, para a compra não entrar em dobro.
    if (erroArquivo || itensComprados.length === 0) {
      if (lancamento) {
        const { error: erroApagar } = await supabase
          .from("lancamentos")
          .delete()
          .eq("id", lancamento.id)
          .eq("household_id", ctx.householdId);
        if (erroApagar) return falha("Não deu para confirmar o que foi gravado. Confira o Extrato antes de tentar de novo.");
      }
      if (erroArquivo) return falha(msgErro(erroArquivo, "Não foi possível fechar a compra."));
      return falha("Esta compra já foi finalizada. Recarregue a página.");
    }

    // Lista restrita não alimenta o catálogo nem a despensa da família.
    revalidar();
    revalidatePath("/lancamentos");
    if (restrita) return OK;
    const [erroCatalogo, erroDespensa] = await Promise.all([
      atualizarCatalogo(supabase, ctx.householdId, comEanEPreco(itensComprados), fornecedor),
      comDespensa ? abastecerDespensa(supabase, ctx, itensComprados.map(paraDespensa)) : null,
    ]);
    return erroCatalogo || erroDespensa ? falha(DESPENSA_FALHOU) : OK;
  });
}

const comEanEPreco = (itens: ItemCompra[]) =>
  itens.flatMap((i) => (i.ean && i.preco != null ? [{ ean: i.ean, preco: i.preco }] : []));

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
): Promise<ActionResult & { ids?: string[]; nomes?: string[] }> {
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
        .select("nome")
        .eq("household_id", ctx.householdId)
        .eq("lista_id", listaId)
        .is("arquivado_em", null)
        .returns<{ nome: string }[]>(),
      supabase
        .from("products_catalog")
        .select("barcode_ean, name, unit, last_paid_price, category")
        .eq("household_id", ctx.householdId)
        .limit(300)
        .returns<{ barcode_ean: string; name: string; unit: string | null; last_paid_price: number | null; category: string | null }[]>(),
      supabase
        .from("itens_compra")
        .select("nome, preco")
        .eq("household_id", ctx.householdId)
        .in("lista_id", listasFamilia)
        .not("preco", "is", null)
        .order("created_at", { ascending: false })
        .limit(400)
        .returns<{ nome: string; preco: number | null }[]>(),
    ]);
    if (erroLeitura) return falha(msgErro(erroLeitura, "Não foi possível adicionar o item."));

    const vistos = new Set((naLista ?? []).map((i) => normalizar(i.nome)));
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
    const preco = item.preco ?? doCat?.last_paid_price ?? ultimoPreco(historico ?? [], item.nome);
    const quantidade = item.quantidade ?? doCat?.unit ?? null;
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


// Do cupom fiscal (NFC-e) direto para o gasto:
// 1) o valor é o total da nota (vNF); sem ele, a soma da lista, só se todos os itens do carrinho têm preço;
// 2) cria o lançamento pago, dividido entre a família na categoria do mercado. A chave da nota vai em `import_chave`
//    (única por família e por quem lançou): o mesmo cupom não vira dois gastos;
// 3) tira da lista só o que está no carrinho e atualiza catálogo e despensa com o que saiu;
// 4) devolve o id do lançamento para o botão "Desfazer".
export async function processarCupomAutomatico(
  cupomTexto: string,
  listaIdOpcional?: string,
): Promise<ActionResult & { lancamentoId?: string; valor?: number }> {
  return comContexto(async (ctx, supabase) => {
    const nfc = extrairDadosNFCe(cupomTexto);
    if (!nfc.valido) {
      return falha("Não reconhecemos este QR Code ou chave de NFC-e. Cole a URL completa ou os 44 dígitos.");
    }
    if (listaIdOpcional && !ehUuid(listaIdOpcional)) return falha("Lista inválida.");

    const [resCategorias, resFormas, resListas] = await Promise.all([
      supabase
        .from("categorias")
        .select("id, nome, nivel1")
        .eq("household_id", ctx.householdId)
        .returns<{ id: string; nome: string; nivel1: string }[]>(),
      supabase
        .from("formas_pagamento")
        .select("id, nome")
        .eq("household_id", ctx.householdId)
        .order("nome")
        .returns<{ id: string; nome: string }[]>(),
      supabase
        .from("listas_compras")
        .select("id, nome, compartilhada_com")
        .eq("household_id", ctx.householdId)
        .order("created_at")
        .returns<{ id: string; nome: string; compartilhada_com: string[] | null }[]>(),
    ]);
    const erroLeitura = resCategorias.error ?? resFormas.error ?? resListas.error;
    if (erroLeitura) return falha(msgErro(erroLeitura, "Não foi possível lançar o cupom fiscal."));
    const formas = resFormas.data ?? [];
    const listas = resListas.data ?? [];

    const catsDespesa = (resCategorias.data ?? []).filter((c) => categoriaServeTipo(c.nivel1, "Despesa"));
    const catId = categoriaDoMercado(catsDespesa) ?? catsDespesa[0]?.id;
    const formaId =
      formas.find((f) => normalizar(f.nome).includes("pix"))?.id ??
      formas.find((f) => normalizar(f.nome).includes("debito") || ehCredito(f.nome))?.id ??
      formas[0]?.id;
    if (!catId || !formaId) {
      return falha("Cadastre ao menos uma categoria e forma de pagamento para lançar o cupom.");
    }

    // Lista pedida e não encontrada (apagada, de outra família, invisível): não cai em outra lista.
    const listaAlvo = listaIdOpcional
      ? listas.find((l) => l.id === listaIdOpcional)
      : listas.find((l) => l.compartilhada_com === null);
    if (listaIdOpcional && !listaAlvo) return falha("Lista inválida.");
    // Lista restrita: nada vai para o catálogo/despensa da família e o gasto nasce só de quem lançou.
    const restrita = listaAlvo ? listaAlvo.compartilhada_com !== null : false;

    // Só o que está no carrinho (o mesmo filtro de arquivarComprados): o que ficou a comprar continua na lista.
    let comprados: ItemCompra[] = [];
    if (listaAlvo) {
      const { data, error: erroLista } = await supabase
        .from("itens_compra")
        .select("*")
        .eq("household_id", ctx.householdId)
        .eq("lista_id", listaAlvo.id)
        .not("comprado_em", "is", null)
        .is("arquivado_em", null)
        .returns<ItemCompra[]>();
      if (erroLista) return falha(msgErro(erroLista, "Não foi possível ler os itens da lista."));
      comprados = data ?? [];
    }

    // Sem o total da nota, a soma da lista só vale completa: um item sem preço subestimaria o gasto.
    const valorFinal = emCentavos(
      nfc.valorTotal && nfc.valorTotal > 0 ? nfc.valorTotal : (totalSeTodosComPreco(comprados) ?? 0),
    );
    if (!(valorFinal > 0)) {
      return falha(
        "O QR Code não trouxe o valor total e o carrinho não tem o preço de todos os itens. Informe o valor no fechamento.",
      );
    }
    if (valorFinal >= VALOR_MAXIMO) return falha("Valor acima do limite.");

    // O índice único é por pessoa (household, created_by, import_chave): o mesmo cupom lido pelo outro do casal
    // passaria. Confere na família antes de gravar.
    // Sem a chave de 44 dígitos não há como saber se o cupom já foi lançado: ler o mesmo QR duas vezes geraria dois gastos.
    if (!nfc.chaveAcesso) {
      return falha("O QR Code não trouxe a chave de acesso do cupom. Cole a URL completa ou os 44 dígitos da chave.");
    }
    const { data: jaLancado } = await supabase
      .from("lancamentos")
      .select("id")
      .eq("household_id", ctx.householdId)
      .eq("import_chave", `nfce:${nfc.chaveAcesso}`)
      .limit(1);
    if (jaLancado?.length) return falha("Esse cupom já foi lançado.");

    // Lança primeiro para que falha de validação/banco nunca deixe lista, catálogo ou despensa alterados.
    const hoje = hojeSP();
    const emCasal = ctx.members.length > 1 && !restrita;
    const obs = `Cupom NFC-e ${nfc.estado ?? "BR"}${nfc.chaveAcesso ? ` · Chave final ${nfc.chaveAcesso.slice(-8)}` : ""}`;
    const { data: lanc, error: erroLanc } = await supabase
      .from("lancamentos")
      .insert({
        household_id: ctx.householdId,
        data: hoje,
        data_pagamento: hoje,
        // O lançamento é do casal: o nome de uma lista que só algumas pessoas veem não vai nele.
        descricao: (listaAlvo?.compartilhada_com === null ? listaAlvo.nome : null) ?? "Mercado (NFC-e)",
        categoria_id: catId,
        forma_pagamento_id: formaId,
        tipo: "Despesa",
        resp_type: emCasal ? "casal" : "member",
        resp_member_id: emCasal ? null : ctx.memberId,
        split_pct: emCasal ? 50 : null,
        pago_por: emCasal ? ctx.memberId : null,
        valor: valorFinal,
        status_pagamento: "Pago",
        obs,
        ...(nfc.chaveAcesso ? { import_chave: `nfce:${nfc.chaveAcesso}` } : {}),
        created_by: ctx.userId,
      })
      .select("id")
      .single<{ id: string }>();
    if (erroLanc?.code === "23505") return falha("Esse cupom já foi lançado.");
    if (erroLanc || !lanc) {
      const padrao = "Não foi possível lançar o cupom fiscal.";
      return falha(erroLanc ? msgErro(erroLanc, padrao) : padrao);
    }

    let arquivados: ItemCompra[] = [];
    if (listaAlvo && comprados.length > 0) {
      const { data, error: erroArquivo } = await supabase
        .from("itens_compra")
        .update({ arquivado_em: new Date().toISOString() })
        .eq("household_id", ctx.householdId)
        .eq("lista_id", listaAlvo.id)
        .in("id", comprados.map((i) => i.id))
        .not("comprado_em", "is", null)
        .is("arquivado_em", null)
        .select("id")
        .returns<{ id: string }[]>();
      // Nada saiu da lista: a compra já foi finalizada (pelo outro, ao mesmo tempo) ou o banco recusou. O gasto
      // recém-gravado sai, para a compra não entrar em dobro.
      if (erroArquivo || !data?.length) {
        const { error: erroApagar } = await supabase
          .from("lancamentos")
          .delete()
          .eq("id", lanc.id)
          .eq("household_id", ctx.householdId);
        if (erroApagar) return falha("Não deu para confirmar o que foi gravado. Confira o Extrato antes de tentar de novo.");
        if (erroArquivo) return falha(msgErro(erroArquivo, "Não foi possível fechar a compra."));
        return falha("Esta compra já foi finalizada. Recarregue a página.");
      }
      const ids = new Set(data.map((i) => i.id));
      arquivados = comprados.filter((i) => ids.has(i.id));
    }

    revalidar();
    revalidatePath("/lancamentos");
    const resultado = { ...OK, lancamentoId: lanc.id, valor: valorFinal };
    if (restrita) return resultado;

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
      return { ...resultado, error: DESPENSA_FALHOU };
    }
    return resultado;
  });
}
