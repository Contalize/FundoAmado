"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import {
  categoriaDoMercado,
  ehSecao,
  extrairUnidadeItem,
  interpretarItemCompra,
  multiplicadorQuantidade,
  normalizar,
  precoValido,
  separarItens,
  sugerirSecao,
  totalSeTodosComPreco,
  ultimaCompra,
  ultimoPreco,
} from "@/lib/compras";
import type { ItemCompra, ResponsavelTipo } from "@/lib/supabase/types";
import { listasDaFamilia } from "@/lib/consulta";
import { msgErro } from "@/lib/erros";
import { ehUuid, numero, opcional, porcentagem, texto } from "@/lib/form";
import { categoriaServeTipo, validarLancamento } from "@/lib/lancamentos";
import { resolverPagador } from "@/lib/pagador";
import { hojeSP } from "@/lib/periodo";
import { normalizarEan } from "@/lib/produtos";
import { extrairDadosNFCe } from "@/lib/cupom";
import type { createClient } from "@/lib/supabase/server";

const revalidar = () => {
  revalidatePath("/compras");
  revalidatePath("/dashboard");
};

const emCentavos = (n: number) => Math.round(n * 100) / 100;

// Campo "preco" do formulário: vazio = sem preço; aceita vírgula ("6,90") e milhar ("1.250,90"). "invalido" barra a ação.
function lerPreco(formData: FormData): number | null | "invalido" {
  if (texto(formData, "preco") === "") return null;
  const n = emCentavos(numero(formData, "preco"));
  return precoValido(n) && n < 1e10 ? n : "invalido";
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
      const { data, error } = await supabase
        .from("itens_compra")
        .update({ comprado_em: agora, ean, ...comPreco })
        .eq("id", existente.id)
        .eq("household_id", ctx.householdId)
        .is("arquivado_em", null)
        .select("id");
      if (error) return falha(msgErro(error, "Não foi possível pôr no carrinho."));
      // A outra pessoa pode ter fechado a compra (arquivando o item) entre a leitura e o update.
      if (!data?.length) return falha("Item não encontrado. Recarregue a página.");
    } else {
      const { error } = await supabase.from("itens_compra").insert({
        household_id: ctx.householdId,
        lista_id: listaId,
        nome,
        secao: sugerirSecao(nome),
        created_by: ctx.userId,
        ean,
        comprado_em: agora,
        ...comPreco,
      });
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

export async function limparComprados(listaId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const { error } = await arquivarComprados(supabase, ctx.householdId, listaId);
    if (error) return falha(msgErro(error, "Não foi possível limpar os itens comprados."));
    revalidar();
    return OK;
  });
}

// "Fechar compra": limpa os comprados e abre o lançamento do gasto já com o nome da lista e a categoria do
// mercado. O valor vem sugerido só se TODOS os itens do carrinho têm preço (um total parcial subestimaria o
// gasto); senão a pessoa informa. Se o lançamento for abandonado, a lista já foi limpa: a compra terminou, e
// o que foi comprado continua na memória das sugestões.
export async function fecharCompra(listaId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const { data: arquivados, error } = await arquivarComprados(supabase, ctx.householdId, listaId);
    if (error) return falha(msgErro(error, "Não foi possível fechar a compra."));
    // O total sai das linhas que foram de fato arquivadas; antes da 0013 não há preco e nada é sugerido.
    const total = totalSeTodosComPreco(arquivados ?? []);
    revalidar();
    redirect(`/lancamentos/novo?compra=${listaId}${total ? `&valor=${total.toFixed(2)}` : ""}`);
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
    const abastecerDespensa = formData.get("abastecerDespensa") === "1";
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

    // Atualiza last_paid_price e last_market_name no catálogo da família para os itens com EAN e preço.
    // Em paralelo: um update por item, e uma compra grande esperava cada ida ao banco em fila. Um EAN por update
    // (vale o último item com ele, como no laço antigo): dois em paralelo na mesma linha gravariam um preço ao acaso.
    const comEanEPreco = restrita
      ? []
      : [
      ...new Map(itensComprados.filter((i) => i.ean && i.preco != null).map((i) => [i.ean, i])).values(),
    ];
    await Promise.all(
      comEanEPreco.map((item) =>
        supabase
          .from("products_catalog")
          .update({
            last_paid_price: item.preco,
            ...(fornecedor ? { last_market_name: fornecedor } : {}),
            updated_at: new Date().toISOString(),
          })
          .eq("household_id", ctx.householdId)
          .eq("barcode_ean", item.ean!),
      ),
    );

    // Abastece a despensa (pantry_items) somando a quantidade comprada. Se a tabela ainda não existir, segue sem falhar.
    if (abastecerDespensa && !restrita && itensComprados.length > 0) {
      const { data: estoqueAtual, error: erroDespensa } = await supabase
        .from("pantry_items")
        .select("id, name, barcode_ean, quantity")
        .eq("household_id", ctx.householdId)
        .returns<{ id: string; name: string; barcode_ean: string | null; quantity: number }[]>();
      if (!erroDespensa && estoqueAtual) {
        for (const item of itensComprados) {
          const qtd = multiplicadorQuantidade(item.quantidade);
          const existente = estoqueAtual.find(
            (p) => (item.ean && p.barcode_ean === item.ean) || normalizar(p.name) === normalizar(item.nome),
          );
          if (existente) {
            await supabase
              .from("pantry_items")
              .update({
                quantity: emCentavos(Number(existente.quantity) + qtd),
                updated_at: new Date().toISOString(),
              })
              .eq("id", existente.id)
              .eq("household_id", ctx.householdId);
          } else {
            await supabase.from("pantry_items").insert({
              household_id: ctx.householdId,
              name: item.nome,
              barcode_ean: item.ean ?? null,
              quantity: qtd,
              min_quantity: 1,
              unit: extrairUnidadeItem(item.quantidade),
              created_by: ctx.userId,
            });
          }
        }
      }
    }


    revalidar();
    revalidatePath("/lancamentos");
    return OK;
  });
}


// Quick Add em linguagem natural ("2 Leite Integral 5,90", "3kg Frango"): extrai quantidade, nome e preço,
// puxa preço/unidade do catálogo da família ou histórico quando ausentes e devolve os IDs para o Desfazer.
export async function adicionarItemNatural(
  listaId: string,
  entradaBruta: string,
  eanOpcional?: string,
): Promise<ActionResult & { ids?: string[]; nomes?: string[] }> {
  const ctx = await (await import("@/lib/household")).getHouseholdContext();
  if (!ctx) return falha("Sessão inválida.");
  if (!ehUuid(listaId)) return falha("Lista inválida.");

  const partes = separarItens(entradaBruta);
  if (partes.length === 0) return falha("Digite ao menos um item.");
  if (partes.length > 100) return falha("Até 100 itens de uma vez.");

  const interpretados = partes.map(interpretarItemCompra);
  if (interpretados.some((i) => !i.nome || i.nome.length > 80)) {
    return falha("Cada item deve ter de 1 a 80 caracteres.");
  }

  const supabase = await (await import("@/lib/supabase/server")).createClient();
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
}

// Do Cupom Fiscal (NFC-e) para Tudo em Background:
// 1) Cria o lançamento pago já dividido entre o casal na categoria Mercado;
// 2) Dá baixa automática nos itens da lista de compras ativa e atualiza catálogo/despensa;
// 3) Devolve o id do lançamento para o botão "Desfazer" no Toast.
export async function processarCupomAutomatico(
  cupomTexto: string,
  listaIdOpcional?: string,
): Promise<ActionResult & { lancamentoId?: string; valor?: number }> {
  const ctx = await (await import("@/lib/household")).getHouseholdContext();
  if (!ctx) return falha("Sessão inválida.");

  const nfc = extrairDadosNFCe(cupomTexto);
  if (!nfc.valido) {
    return falha("Não reconhecemos este QR Code ou chave de NFC-e. Cole a URL completa ou os 44 dígitos.");
  }

  const supabase = await (await import("@/lib/supabase/server")).createClient();
  const [{ data: categorias }, { data: formas }, { data: listas }] = await Promise.all([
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

  const catsDespesa = (categorias ?? []).filter((c) => categoriaServeTipo(c.nivel1, "Despesa"));
  const catId = categoriaDoMercado(catsDespesa) ?? catsDespesa[0]?.id;
  const formaId =
    (formas ?? []).find((f) => normalizar(f.nome).includes("pix"))?.id ??
    (formas ?? []).find((f) => normalizar(f.nome).includes("debito") || normalizar(f.nome).includes("credito"))?.id ??
    formas?.[0]?.id;

  if (!catId || !formaId) {
    return falha("Cadastre ao menos uma categoria e forma de pagamento para lançar o cupom.");
  }

  const listaAlvo = (listaIdOpcional && ehUuid(listaIdOpcional) ? listas?.find((l) => l.id === listaIdOpcional) : undefined) ?? listas?.find((l) => l.compartilhada_com === null);
  // Lista restrita: nada vai para o catálogo/despensa da família e o gasto nasce só de quem lançou.
  const restrita = listaAlvo ? listaAlvo.compartilhada_com !== null : false;
  let somaLista = 0;
  const agora = new Date().toISOString();

  const itensParaDespensa: { nome: string; ean?: string | null; qtd: number; unit: string }[] = [];
  let abertos: ItemCompra[] = [];
  if (listaAlvo) {
    const { data, error: erroLista } = await supabase
      .from("itens_compra")
      .select("*")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", listaAlvo.id)
      .is("arquivado_em", null)
      .returns<ItemCompra[]>();
    if (erroLista) return falha(msgErro(erroLista, "Não foi possível ler os itens da lista."));
    abertos = data ?? [];

    for (const item of abertos) {
      if (item.preco != null) {
        somaLista += multiplicadorQuantidade(item.quantidade) * item.preco;
      }
      itensParaDespensa.push({
        nome: item.nome,
        ean: item.ean,
        qtd: multiplicadorQuantidade(item.quantidade),
        unit: extrairUnidadeItem(item.quantidade),
      });
    }
  }

  if (nfc.itens && nfc.itens.length > 0) {
    for (const itemNfc of nfc.itens) {
      if (
        !itensParaDespensa.some(
          (p) => (itemNfc.ean && p.ean === itemNfc.ean) || normalizar(p.nome) === normalizar(itemNfc.nome),
        )
      ) {
        itensParaDespensa.push({
          nome: itemNfc.nome,
          ean: itemNfc.ean ?? null,
          qtd: itemNfc.quantidade > 0 ? itemNfc.quantidade : 1,
          unit: itemNfc.unidade ? itemNfc.unidade.slice(0, 20) : "un",
        });
      }
    }
  }

  const valorFinal = emCentavos(nfc.valorTotal && nfc.valorTotal > 0 ? nfc.valorTotal : somaLista);
  if (!valorFinal || valorFinal <= 0 || !Number.isFinite(valorFinal) || valorFinal >= 1e10) {
    return falha("O QR Code não trouxe o valor total e a lista não tinha preços. Informe o valor no fechamento.");
  }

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
      created_by: ctx.userId,
    })
    .select("id")
    .single<{ id: string }>();

  if (erroLanc || !lanc) return falha(msgErro(erroLanc, "Não foi possível lançar o cupom fiscal."));

  if (listaAlvo && abertos.length > 0) {
    await supabase
      .from("itens_compra")
      .update({ comprado_em: agora, arquivado_em: agora })
      .eq("household_id", ctx.householdId)
      .eq("lista_id", listaAlvo.id)
      .is("arquivado_em", null)
      .in("id", abertos.map((i) => i.id));

    for (const item of abertos) {
      if (item.ean && item.preco != null && !restrita) {
        await supabase
          .from("products_catalog")
          .update({
            last_paid_price: item.preco,
            ...(nfc.fornecedor ? { last_market_name: nfc.fornecedor } : {}),
            updated_at: agora,
          })
          .eq("household_id", ctx.householdId)
          .eq("barcode_ean", item.ean);
      }
    }
  }

  // Se o cupom veio com itens detalhados (XML NFC-e), atualiza os preços e nomes no catálogo da família
  if (nfc.itens && nfc.itens.length > 0 && !restrita) {
    for (const itemNfc of nfc.itens) {
      if (itemNfc.ean) {
        await supabase.from("products_catalog").upsert(
          {
            household_id: ctx.householdId,
            barcode_ean: itemNfc.ean,
            name: itemNfc.nome,
            unit: itemNfc.unidade ?? null,
            last_paid_price: itemNfc.precoUnitario,
            last_market_name: nfc.fornecedor ?? null,
            source: "nfce",
            created_by: ctx.userId,
            updated_at: agora,
          },
          { onConflict: "household_id,barcode_ean" },
        );
      }
    }
  }

  if (itensParaDespensa.length > 0 && !restrita) {
    const { data: estoqueAtual, error: erroDespensa } = await supabase
      .from("pantry_items")
      .select("id, name, barcode_ean, quantity")
      .eq("household_id", ctx.householdId)
      .returns<{ id: string; name: string; barcode_ean: string | null; quantity: number }[]>();
    if (!erroDespensa && estoqueAtual) {
      for (const item of itensParaDespensa) {
        const existente = estoqueAtual.find(
          (p) => (item.ean && p.barcode_ean === item.ean) || normalizar(p.name) === normalizar(item.nome),
        );
        if (existente) {
          await supabase
            .from("pantry_items")
            .update({
              quantity: emCentavos(Number(existente.quantity) + item.qtd),
              updated_at: agora,
            })
            .eq("id", existente.id)
            .eq("household_id", ctx.householdId);
        } else {
          await supabase.from("pantry_items").insert({
            household_id: ctx.householdId,
            name: item.nome.slice(0, 80),
            barcode_ean: item.ean ?? null,
            quantity: item.qtd,
            min_quantity: 1,
            unit: item.unit,
            created_by: ctx.userId,
          });
        }
      }
    }
  }

  revalidar();
  revalidatePath("/lancamentos");
  return { ...OK, lancamentoId: lanc.id, valor: valorFinal };
}
