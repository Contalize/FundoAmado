"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { ehUuid, texto } from "@/lib/form";
import { msgErro } from "@/lib/erros";
import {
  categoriaDeMesmoNome,
  ehGrupoCategoria,
  formaEhCredito,
  nomeComPrefixo,
  nomeCurto,
  nomeDeCadastro,
  prefixoDaCategoria,
  prefixoDe,
  sugeridasQueFaltam,
} from "@/lib/cadastros";

// Categorias e formas aparecem em quase todas as telas: renova o app todo.
function revalidar() {
  revalidatePath("/", "layout");
}

const JA_EXISTE = "Já existe um cadastro com esse nome.";
const EM_USO =
  "Está em uso (lançamentos, fixos ou provisões). Renomeie em vez de excluir, para não perder o histórico.";

// ── Categorias ──────────────────────────────────────────────────
// Sem `pai`, cria uma categoria nova (ela é o próprio grupo); com `pai`, uma subcategoria dentro dele. Devolve o id para
// o lançamento já sair com a categoria criada escolhida. A mesma categoria com outra grafia ("pedagio" × "Pedágio") não
// é criada de novo: no lançamento (`usarExistente`) volta a existente para ser escolhida; na tela de categorias, recusa.
export async function criarCategoria(
  formData: FormData,
): Promise<ActionResult & { id?: string; existente?: { nome: string; nivel1: string } }> {
  return comContexto(async (ctx, supabase) => {
    const pai = texto(formData, "pai");
    const grupo = texto(formData, "grupo");
    if (!nomeDeCadastro(texto(formData, "nome"))) return falha("Informe o nome (até 60 letras).");
    if (!ehGrupoCategoria(grupo)) return falha("Escolha o tipo da categoria.");
    const nome = nomeComPrefixo(texto(formData, "nome"), pai ? prefixoDaCategoria(pai) : "");
    if (!nome) return falha(`Com “${pai}” na frente, o nome passa de 60 letras. Encurte.`);

    if (pai) {
      const { data: mae } = await supabase
        .from("categorias")
        .select("id")
        .eq("household_id", ctx.householdId)
        .eq("nivel2", pai)
        .limit(1)
        .maybeSingle();
      if (!mae) return falha("Categoria não encontrada. Atualize a página.");
    }

    const { data: atuais, error: erroLer } = await supabase
      .from("categorias")
      .select("id, nome, nivel1, nivel2")
      .eq("household_id", ctx.householdId)
      .returns<{ id: string; nome: string; nivel1: string; nivel2: string }[]>();
    if (erroLer) return falha(msgErro(erroLer, "Não foi possível criar a categoria."));
    const igual = categoriaDeMesmoNome(atuais ?? [], nome);
    if (igual) {
      if (texto(formData, "usarExistente") === "1") {
        return { ...OK, id: igual.id, existente: { nome: igual.nome, nivel1: igual.nivel1 } };
      }
      const curto = nomeCurto(igual.nome);
      return falha(`Já existe “${curto}”${curto === igual.nivel2 ? "" : ` em ${igual.nivel2}`}.`);
    }

    const { data: criada, error } = await supabase
      .from("categorias")
      .insert({ household_id: ctx.householdId, nome, nivel1: grupo, nivel2: pai || nome })
      .select("id")
      .single<{ id: string }>();
    if (error) return falha(error.code === "23505" ? JA_EXISTE : msgErro(error, "Não foi possível criar a categoria."));
    revalidar();
    return { ...OK, id: criada.id };
  });
}

// "Adicionar sugeridas": só as que a família ainda não tem. Tocar duas vezes não duplica: a segunda leitura já as acha,
// e se as duas chegarem juntas o banco ignora o nome repetido (unique household_id + nome).
export async function adicionarCategoriasSugeridas(): Promise<ActionResult & { adicionadas?: string[] }> {
  return comContexto(async (ctx, supabase) => {
    const { data: atuais, error: erroLer } = await supabase
      .from("categorias")
      .select("nome")
      .eq("household_id", ctx.householdId)
      .returns<{ nome: string }[]>();
    if (erroLer) return falha(msgErro(erroLer, "Não foi possível adicionar as sugeridas."));
    const faltam = sugeridasQueFaltam(atuais ?? []);
    if (faltam.length === 0) return { ...OK, adicionadas: [] };

    const { data, error } = await supabase
      .from("categorias")
      .upsert(
        faltam.map((c) => ({ household_id: ctx.householdId, ...c })),
        { onConflict: "household_id,nome", ignoreDuplicates: true },
      )
      .select("nome")
      .returns<{ nome: string }[]>();
    if (error) return falha(msgErro(error, "Não foi possível adicionar as sugeridas."));
    revalidar();
    return { ...OK, adicionadas: (data ?? []).map((c) => nomeCurto(c.nome)) };
  });
}

export async function renomearCategoria(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Categoria inválida.");
    if (!nomeDeCadastro(texto(formData, "nome"))) return falha("Informe o nome (até 60 letras).");

    const { data: atual } = await supabase
      .from("categorias")
      .select("nome, nivel2")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{ nome: string; nivel2: string }>();
    if (!atual) return falha("Categoria não encontrada.");
    // A tela mostra "Água" dentro de Moradia: o novo nome ganha o mesmo prefixo ("Moradia - ").
    const nome = nomeComPrefixo(texto(formData, "nome"), prefixoDe(atual.nome));
    if (!nome) return falha("Com a categoria na frente, o nome passa de 60 letras. Encurte.");

    // nivel2 é a categoria. Na que é o próprio grupo (nivel2 = nome) e está sozinha nele, o grupo acompanha o novo
    // nome; com subcategorias dentro, o grupo fica, senão ela sairia de perto delas.
    let grupoAcompanha = false;
    if (atual.nivel2 === atual.nome) {
      const { count } = await supabase
        .from("categorias")
        .select("id", { count: "exact", head: true })
        .eq("household_id", ctx.householdId)
        .eq("nivel2", atual.nivel2);
      grupoAcompanha = count === 1;
    }
    const { error } = await supabase
      .from("categorias")
      .update({ nome, ...(grupoAcompanha ? { nivel2: nome } : {}) })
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
