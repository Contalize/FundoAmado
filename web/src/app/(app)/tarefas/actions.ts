"use server";

import { revalidatePath } from "next/cache";
import type { HouseholdContext } from "@/lib/household";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { msgErro } from "@/lib/erros";
import { ehUuid, texto } from "@/lib/form";
import { dataNaFaixa } from "@/lib/lancamentos";
import { PRIORIDADES, STATUS_ABERTOS, STATUS_MUDAVEIS } from "@/lib/tarefas";
import type { PrioridadeTarefa, StatusTarefa } from "@/lib/supabase/types";

const SUMIU = "Tarefa não encontrada. Recarregue a página.";

interface Campos {
  titulo: string;
  descricao: string | null;
  prazo: string | null;
  prioridade: PrioridadeTarefa;
  projeto_id: string | null;
  etapa_id: string | null;
}

// Campos comuns a criar e editar. O FormData não é confiável: tudo é validado aqui.
function lerCampos(formData: FormData): { campos: Campos } | { erro: string } {
  const titulo = texto(formData, "titulo");
  const descricao = texto(formData, "descricao");
  const prazo = texto(formData, "prazo");
  const prioridade = PRIORIDADES.find((p) => p === formData.get("prioridade"));
  // "" | "<projetoId>" | "<projetoId>:<etapaId>"
  const vinculo = texto(formData, "vinculo");
  const partes = vinculo ? vinculo.split(":") : [];

  if (!titulo || titulo.length > 120) return { erro: "O título deve ter de 1 a 120 caracteres." };
  if (descricao.length > 1000) return { erro: "A descrição pode ter até 1000 caracteres." };
  if (prazo && !dataNaFaixa(prazo)) return { erro: "Prazo inválido." };
  if (!prioridade) return { erro: "Prioridade inválida." };
  // Toda parte do vínculo passa pelo uuid antes de ir ao banco: um id malformado viraria erro de sintaxe do Postgres.
  if (partes.length > 2 || !partes.every(ehUuid)) return { erro: "Vínculo inválido." };

  const [projeto_id = null, etapa_id = null] = partes;
  return {
    campos: {
      titulo,
      descricao: descricao || null,
      prazo: prazo || null,
      prioridade,
      projeto_id,
      etapa_id,
    },
  };
}

// Só vale id de membro desta household; o resto ("" = os dois, ou lixo) vira null.
function lerAtribuido(formData: FormData, ctx: HouseholdContext): string | null {
  const id = texto(formData, "atribuidoA");
  return ctx.members.some((m) => m.id === id) ? id : null;
}

export async function criarTarefa(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const lido = lerCampos(formData);
    const escopo = texto(formData, "escopo");
    if ("erro" in lido) return falha(lido.erro);
    if (escopo !== "casal" && escopo !== "eu") return falha("Escopo inválido.");

    // "eu" é sempre do próprio usuário (o id nunca vem do formulário) e sem atribuição.
    const individual = escopo === "eu";
    const { error } = await supabase.from("tarefas").insert({
      household_id: ctx.householdId,
      ...lido.campos,
      resp_type: individual ? "member" : "casal",
      resp_member_id: individual ? ctx.memberId : null,
      atribuido_a: individual ? null : lerAtribuido(formData, ctx),
      created_by: ctx.userId,
    });
    if (error) return falha(msgErro(error, "Não foi possível criar a tarefa."));
    revalidatePath("/tarefas");
    revalidatePath("/dashboard");
    return OK;
  });
}

// O escopo nunca muda na edição (o trigger também barra).
export async function editarTarefa(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Tarefa inválida.");
    const lido = lerCampos(formData);
    const status = STATUS_ABERTOS.find((s) => s === formData.get("status"));
    const aguardandoDe = texto(formData, "aguardandoDe");
    if ("erro" in lido) return falha(lido.erro);
    if (!status) return falha("Status inválido.");
    if (aguardandoDe.length > 120) return falha('"Aguardando de" pode ter até 120 caracteres.');

    const { data, error } = await supabase
      .from("tarefas")
      .update({
        ...lido.campos,
        status,
        aguardando_de: status === "Aguardando" ? aguardandoDe || null : null,
        concluida_em: null,
        // Só tarefa Casal manda este campo; em individual o CHECK do banco rejeita.
        ...(formData.has("atribuidoA") ? { atribuido_a: lerAtribuido(formData, ctx) } : {}),
      })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      // Editar não reabre: se foi concluída em outro aparelho, a página está desatualizada.
      .neq("status", "Concluída")
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível salvar a tarefa."));
    if (!data?.length) return falha("Tarefa não encontrada ou já concluída. Recarregue a página.");
    revalidatePath("/tarefas");
    revalidatePath("/dashboard");
    return OK;
  });
}

export async function mudarStatus(id: string, status: StatusTarefa): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Tarefa inválida.");
    if (!STATUS_MUDAVEIS.includes(status)) return falha("Status inválido.");

    const { data, error } = await supabase
      .from("tarefas")
      .update({
        status,
        concluida_em: status === "Concluída" ? new Date().toISOString() : null,
        aguardando_de: null,
      })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível atualizar o status da tarefa."));
    if (!data?.length) return falha(SUMIU);
    revalidatePath("/tarefas");
    revalidatePath("/dashboard");
    return OK;
  });
}

export async function excluirTarefa(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Tarefa inválida.");
    const { data, error } = await supabase
      .from("tarefas")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível excluir a tarefa."));
    if (!data?.length) return falha(SUMIU);
    revalidatePath("/tarefas");
    revalidatePath("/dashboard");
    return OK;
  });
}
