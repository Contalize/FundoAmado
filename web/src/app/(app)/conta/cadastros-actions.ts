"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { ehUuid, texto } from "@/lib/form";
import { msgErro } from "@/lib/erros";
import { ehGrupoCategoria, formaEhCredito, nomeDeCadastro } from "@/lib/cadastros";

// Categorias e formas aparecem em quase todas as telas: renova o app todo.
function revalidar() {
  revalidatePath("/", "layout");
}

const JA_EXISTE = "Já existe um cadastro com esse nome.";
const EM_USO =
  "Está em uso (lançamentos, fixos ou provisões). Renomeie em vez de excluir, para não perder o histórico.";

// ── Categorias ──────────────────────────────────────────────────
export async function criarCategoria(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const nome = nomeDeCadastro(texto(formData, "nome"));
    const grupo = texto(formData, "grupo");
    if (!nome) return falha("Informe o nome (até 60 letras).");
    if (!ehGrupoCategoria(grupo)) return falha("Escolha o tipo da categoria.");

    const { error } = await supabase
      .from("categorias")
      .insert({ household_id: ctx.householdId, nome, nivel1: grupo, nivel2: nome });
    if (error) return falha(error.code === "23505" ? JA_EXISTE : msgErro(error, "Não foi possível criar a categoria."));
    revalidar();
    return OK;
  });
}

export async function renomearCategoria(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const nome = nomeDeCadastro(texto(formData, "nome"));
    if (!ehUuid(id)) return falha("Categoria inválida.");
    if (!nome) return falha("Informe o nome (até 60 letras).");

    const { data: atual } = await supabase
      .from("categorias")
      .select("nome, nivel2")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{ nome: string; nivel2: string }>();
    if (!atual) return falha("Categoria não encontrada.");

    // nivel2 é o rótulo do agrupamento no Início ("Por categoria"). Nas categorias que eram o próprio
    // grupo (nivel2 = nome), o grupo acompanha o novo nome; nas demais, fica como está.
    const { error } = await supabase
      .from("categorias")
      .update({ nome, ...(atual.nivel2 === atual.nome ? { nivel2: nome } : {}) })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(error.code === "23505" ? JA_EXISTE : msgErro(error, "Não foi possível renomear."));
    revalidar();
    return OK;
  });
}

export async function excluirCategoria(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Categoria inválida.");
    const { error } = await supabase
      .from("categorias")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    // 23503 = chave estrangeira: algum lançamento, fixo ou provisão ainda usa a categoria.
    if (error) return falha(error.code === "23503" ? EM_USO : msgErro(error, "Não foi possível excluir."));
    revalidar();
    return OK;
  });
}

// ── Formas de pagamento ─────────────────────────────────────────
export async function criarForma(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const nome = nomeDeCadastro(texto(formData, "nome"));
    if (!nome) return falha("Informe o nome (até 60 letras).");

    const { error } = await supabase
      .from("formas_pagamento")
      .insert({ household_id: ctx.householdId, nome });
    if (error) return falha(error.code === "23505" ? JA_EXISTE : msgErro(error, "Não foi possível criar a forma."));
    revalidar();
    return OK;
  });
}

export async function renomearForma(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const nome = nomeDeCadastro(texto(formData, "nome"));
    if (!ehUuid(id)) return falha("Forma inválida.");
    if (!nome) return falha("Informe o nome (até 60 letras).");

    const { data: atual } = await supabase
      .from("formas_pagamento")
      .select("nome")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{ nome: string }>();
    if (!atual) return falha("Forma não encontrada.");
    if (formaEhCredito(atual.nome)) {
      return falha("“Crédito” não pode ser renomeada: é ela que liga o parcelamento no cartão.");
    }

    const { error } = await supabase
      .from("formas_pagamento")
      .update({ nome })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(error.code === "23505" ? JA_EXISTE : msgErro(error, "Não foi possível renomear."));
    revalidar();
    return OK;
  });
}

export async function excluirForma(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Forma inválida.");

    const { data: atual } = await supabase
      .from("formas_pagamento")
      .select("nome")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{ nome: string }>();
    if (!atual) return falha("Forma não encontrada.");
    if (formaEhCredito(atual.nome)) {
      return falha("“Crédito” não pode ser excluída: é ela que liga o parcelamento no cartão.");
    }

    const { error } = await supabase
      .from("formas_pagamento")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(error.code === "23503" ? EM_USO : msgErro(error, "Não foi possível excluir."));
    revalidar();
    return OK;
  });
}
