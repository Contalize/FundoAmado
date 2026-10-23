"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { ehSecao, normalizar, sugerirSecao } from "@/lib/compras";
import { msgErro } from "@/lib/erros";
import { ehUuid, opcional, texto } from "@/lib/form";
import type { createClient } from "@/lib/supabase/server";

const revalidar = () => revalidatePath("/compras");

export async function criarLista(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const nome = texto(formData, "nome");
    if (!nome || nome.length > 60) return falha("O nome da lista deve ter de 1 a 60 caracteres.");

    const { error } = await supabase
      .from("listas_compras")
      .insert({ household_id: ctx.householdId, nome, created_by: ctx.userId });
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

// `secao` do formulário é opcional: ausente ou fora da lista, o nome decide (sugerirSecao).
export async function adicionarItem(listaId: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const nome = texto(formData, "nome");
    const quantidade = opcional(formData, "quantidade");
    if (!nome || nome.length > 80) return falha("O item deve ter de 1 a 80 caracteres.");
    if (quantidade && quantidade.length > 30) return falha("A quantidade pode ter até 30 caracteres.");
    const escolhida = formData.get("secao");
    const secao = ehSecao(escolhida) ? escolhida : sugerirSecao(nome);

    // O que já está na lista (a comprar ou no carrinho) não se repete: a pessoa vê o item e marca.
    const { data: naLista, error: erroLeitura } = await supabase
      .from("itens_compra")
      .select("nome")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", listaId)
      .is("arquivado_em", null)
      .returns<{ nome: string }[]>();
    if (erroLeitura) return falha(msgErro(erroLeitura, "Não foi possível adicionar o item."));
    if (naLista?.some((i) => normalizar(i.nome) === normalizar(nome))) {
      return falha(`"${nome}" já está na lista.`);
    }

    const { error } = await supabase.from("itens_compra").insert({
      household_id: ctx.householdId,
      lista_id: listaId,
      nome,
      quantidade,
      secao,
      created_by: ctx.userId,
    });
    if (error) return falha(msgErro(error, "Não foi possível adicionar o item."));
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

// Tira da lista os itens já comprados, mas guarda (arquivado) para as sugestões de itens frequentes.
async function arquivarComprados(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  listaId: string,
) {
  return supabase
    .from("itens_compra")
    .update({ arquivado_em: new Date().toISOString() })
    .eq("household_id", householdId)
    .eq("lista_id", listaId)
    .not("comprado_em", "is", null)
    .is("arquivado_em", null);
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
// mercado. O valor a pessoa informa (o app não sabe o preço). Se o lançamento for abandonado, a lista já
// foi limpa: a compra terminou, e o que foi comprado continua na memória das sugestões.
export async function fecharCompra(listaId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const { error } = await arquivarComprados(supabase, ctx.householdId, listaId);
    if (error) return falha(msgErro(error, "Não foi possível fechar a compra."));
    revalidar();
    redirect(`/lancamentos/novo?compra=${listaId}`);
  });
}
