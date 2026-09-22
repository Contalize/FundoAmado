"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext, type HouseholdContext } from "@/lib/household";
import { msgErro } from "@/lib/erros";
import { rangeDoMes } from "@/lib/periodo";
import type { Recorrente } from "@/lib/supabase/types";

export interface ActionResult {
  error: string | null;
}

const OK: ActionResult = { error: null };
const falha = (error: string): ActionResult => ({ error });
const SEM_SESSAO = falha("Sessão inválida.");

type RecorrenteComForma = Recorrente & { formas_pagamento: { nome: string } | null };

function revalidarPlanejamento() {
  revalidatePath("/orcamento");
  revalidatePath("/dashboard");
  revalidatePath("/historico");
}

// Porcentagem 0..100. Campo vazio ou fora da faixa é inválido (Number("") daria 0% e
// jogaria o gasto todo pro 2º membro; cortar 250 em 100 esconderia o erro).
function lerPct(raw: FormDataEntryValue): number | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const pct = Number(raw);
  return Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : null;
}

// "casal" → divide por splitPct; senão só vale o id do próprio usuário (individual).
function lerResponsavel(formData: FormData, ctx: HouseholdContext) {
  const resp = String(formData.get("resp") ?? "casal");
  if (resp === "casal") {
    const pct = lerPct(formData.get("splitPct") ?? "50");
    if (pct === null) return null;
    return { resp_type: "casal" as const, resp_member_id: null, split_pct: pct };
  }
  if (resp !== ctx.memberId) return null;
  return { resp_type: "member" as const, resp_member_id: resp, split_pct: null };
}

// Na edição o responsável nunca muda (senão um membro tira uma linha Casal do outro).
// Só linhas Casal mandam splitPct; em linha individual o check do banco rejeita.
function lerSplitEdicao(formData: FormData): { split_pct?: number } | null {
  const raw = formData.get("splitPct");
  if (raw === null) return {};
  const pct = lerPct(raw);
  return pct === null ? null : { split_pct: pct };
}

// ── Orçamento ───────────────────────────────────────────────────
export async function salvarOrcamento(formData: FormData): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return SEM_SESSAO;

  const definir: { household_id: string; categoria_id: string; valor: number }[] = [];
  const remover: string[] = [];
  for (const [key, raw] of formData.entries()) {
    if (!key.startsWith("orc_")) continue;
    const categoriaId = key.slice(4);
    const valor = Number(raw);
    if (!Number.isFinite(valor) || valor < 0) return falha("Valor de orçamento inválido.");
    if (valor > 0) {
      definir.push({
        household_id: ctx.householdId,
        categoria_id: categoriaId,
        valor: Number(valor.toFixed(2)),
      });
    } else {
      remover.push(categoriaId);
    }
  }

  const supabase = await createClient();
  if (definir.length) {
    const { error } = await supabase
      .from("orcamentos")
      .upsert(definir, { onConflict: "household_id,categoria_id" });
    if (error) return falha(msgErro(error, "Não foi possível salvar o orçamento."));
  }
  if (remover.length) {
    const { error } = await supabase
      .from("orcamentos")
      .delete()
      .eq("household_id", ctx.householdId)
      .in("categoria_id", remover);
    if (error) return falha(msgErro(error, "Não foi possível salvar o orçamento."));
  }
  revalidarPlanejamento();
  return OK;
}

// ── Recorrentes ─────────────────────────────────────────────────
export async function criarRecorrente(formData: FormData): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return SEM_SESSAO;
  const resp = lerResponsavel(formData, ctx);
  const valor = Number(formData.get("valor") ?? 0);
  const dia = Math.floor(Number(formData.get("dia") ?? 0));
  const descricao = String(formData.get("descricao") ?? "").trim();
  const categoriaId = String(formData.get("categoriaId") ?? "");
  const formaPagamentoId = String(formData.get("formaPagamentoId") ?? "");
  if (!resp) return falha("Responsável inválido.");
  if (!descricao || !categoriaId || !formaPagamentoId) return falha("Preencha todos os campos.");
  if (!(valor > 0)) return falha("Valor inválido.");
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) return falha("Dia de vencimento inválido.");

  const supabase = await createClient();
  const { error } = await supabase.from("recorrentes").insert({
    household_id: ctx.householdId,
    descricao,
    categoria_id: categoriaId,
    forma_pagamento_id: formaPagamentoId,
    valor,
    dia_vencimento: dia,
    conta: String(formData.get("conta") ?? "").trim() || null,
    ...resp,
  });
  if (error) return falha(msgErro(error, "Não foi possível criar o fixo."));
  revalidarPlanejamento();
  return OK;
}

export async function editarRecorrente(id: string, formData: FormData): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return SEM_SESSAO;
  const split = lerSplitEdicao(formData);
  const valor = Number(formData.get("valor") ?? 0);
  const dia = Math.floor(Number(formData.get("dia") ?? 0));
  const descricao = String(formData.get("descricao") ?? "").trim();
  const categoriaId = String(formData.get("categoriaId") ?? "");
  const formaPagamentoId = String(formData.get("formaPagamentoId") ?? "");
  if (!split) return falha("Divisão inválida.");
  if (!descricao || !categoriaId || !formaPagamentoId) return falha("Preencha todos os campos.");
  if (!(valor > 0)) return falha("Valor inválido.");
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) return falha("Dia de vencimento inválido.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("recorrentes")
    .update({
      descricao,
      categoria_id: categoriaId,
      forma_pagamento_id: formaPagamentoId,
      valor,
      dia_vencimento: dia,
      conta: String(formData.get("conta") ?? "").trim() || null,
      ...split,
    })
    .eq("id", id)
    .eq("household_id", ctx.householdId);
  if (error) return falha(msgErro(error, "Não foi possível salvar o fixo."));
  revalidarPlanejamento();
  return OK;
}

export async function excluirRecorrente(id: string): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return SEM_SESSAO;
  const supabase = await createClient();
  const { error } = await supabase
    .from("recorrentes")
    .delete()
    .eq("id", id)
    .eq("household_id", ctx.householdId);
  if (error) return falha(msgErro(error, "Não foi possível excluir o fixo."));
  revalidarPlanejamento();
  return OK;
}

export async function alternarRecorrente(id: string, ativo: boolean): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return SEM_SESSAO;
  const supabase = await createClient();
  const { error } = await supabase
    .from("recorrentes")
    .update({ ativo })
    .eq("id", id)
    .eq("household_id", ctx.householdId);
  if (error) return falha(msgErro(error, "Não foi possível atualizar o fixo."));
  revalidarPlanejamento();
  return OK;
}

function linhaLancamento(ctx: HouseholdContext, rec: RecorrenteComForma, mes: number, ano: number) {
  const dia = Math.min(rec.dia_vencimento, new Date(ano, mes, 0).getDate());
  const data = `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  return {
    household_id: ctx.householdId,
    data,
    descricao: rec.descricao,
    categoria_id: rec.categoria_id,
    forma_pagamento_id: rec.forma_pagamento_id,
    tipo: "Despesa" as const,
    resp_type: rec.resp_type,
    resp_member_id: rec.resp_member_id,
    split_pct: rec.split_pct,
    valor: rec.valor,
    conta: rec.conta,
    data_pagamento: data,
    status_pagamento: rec.formas_pagamento?.nome === "Crédito" ? ("A Pagar" as const) : ("Pago" as const),
    recorrente_id: rec.id,
    created_by: ctx.userId,
  };
}

// Lança um recorrente (ou todos os ativos ainda não lançados) no mês.
// Pula os que já têm lançamento no mês, então é seguro repetir.
async function lancarNoMes(
  recorrenteId: string | null,
  mes: number,
  ano: number,
): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return SEM_SESSAO;
  if (!Number.isInteger(mes) || mes < 1 || mes > 12) return falha("Mês inválido.");
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) return falha("Ano inválido.");
  const supabase = await createClient();

  let query = supabase
    .from("recorrentes")
    .select("*, formas_pagamento(nome)")
    .eq("household_id", ctx.householdId)
    .eq("ativo", true);
  if (recorrenteId) query = query.eq("id", recorrenteId);
  const { data: recorrentes, error: erroRec } = await query.returns<RecorrenteComForma[]>();
  if (erroRec) return falha(msgErro(erroRec, "Não foi possível carregar os fixos."));

  const { inicio, fimExclusivo } = rangeDoMes(mes, ano);
  const { data: jaLancados, error: erroJa } = await supabase
    .from("lancamentos")
    .select("recorrente_id")
    .eq("household_id", ctx.householdId)
    .gte("data", inicio)
    .lt("data", fimExclusivo)
    .not("recorrente_id", "is", null)
    .returns<{ recorrente_id: string }[]>();
  if (erroJa) return falha(msgErro(erroJa, "Não foi possível verificar os lançamentos já feitos."));
  const feitos = new Set((jaLancados ?? []).map((l) => l.recorrente_id));

  const rows = (recorrentes ?? [])
    .filter((r) => !feitos.has(r.id))
    .map((r) => linhaLancamento(ctx, r, mes, ano));
  // Um a um: 23505 = já existe lançamento desse recorrente nesta data, que pode ser um
  // individual do parceiro (o RLS esconde de jaLancados). Pula esse e segue o lote.
  for (const row of rows) {
    const { error } = await supabase.from("lancamentos").insert(row);
    if (error && error.code !== "23505") {
      revalidarPlanejamento(); // as linhas anteriores do lote já foram gravadas
      return falha(msgErro(error, "Não foi possível lançar o fixo."));
    }
  }
  revalidarPlanejamento();
  return OK;
}

export async function lancarRecorrente(id: string, mes: number, ano: number) {
  return lancarNoMes(id, mes, ano);
}

export async function lancarTodosRecorrentes(mes: number, ano: number) {
  return lancarNoMes(null, mes, ano);
}

// ── Provisões ───────────────────────────────────────────────────
export async function criarProvisao(formData: FormData): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return SEM_SESSAO;
  const resp = lerResponsavel(formData, ctx);
  const valor = Number(formData.get("valor") ?? 0);
  const descricao = String(formData.get("descricao") ?? "").trim();
  const dataPrevista = String(formData.get("dataPrevista") ?? "");
  if (!resp) return falha("Responsável inválido.");
  if (!descricao || !dataPrevista) return falha("Preencha todos os campos.");
  if (!(valor > 0)) return falha("Valor inválido.");

  const supabase = await createClient();
  const { error } = await supabase.from("provisoes").insert({
    household_id: ctx.householdId,
    descricao,
    valor,
    data_prevista: dataPrevista,
    categoria_id: String(formData.get("categoriaId") ?? "") || null,
    obs: String(formData.get("obs") ?? "").trim() || null,
    ...resp,
  });
  if (error) return falha(msgErro(error, "Não foi possível criar a provisão."));
  revalidarPlanejamento();
  return OK;
}

export async function editarProvisao(id: string, formData: FormData): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return SEM_SESSAO;
  const split = lerSplitEdicao(formData);
  const valor = Number(formData.get("valor") ?? 0);
  const descricao = String(formData.get("descricao") ?? "").trim();
  const dataPrevista = String(formData.get("dataPrevista") ?? "");
  if (!split) return falha("Divisão inválida.");
  if (!descricao || !dataPrevista) return falha("Preencha todos os campos.");
  if (!(valor > 0)) return falha("Valor inválido.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("provisoes")
    .update({
      descricao,
      valor,
      data_prevista: dataPrevista,
      categoria_id: String(formData.get("categoriaId") ?? "") || null,
      obs: String(formData.get("obs") ?? "").trim() || null,
      ...split,
    })
    .eq("id", id)
    .eq("household_id", ctx.householdId);
  if (error) return falha(msgErro(error, "Não foi possível salvar a provisão."));
  revalidarPlanejamento();
  return OK;
}

export async function marcarProvisaoPaga(id: string): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return SEM_SESSAO;
  const supabase = await createClient();
  const { error } = await supabase
    .from("provisoes")
    .update({ status: "Pago" })
    .eq("id", id)
    .eq("household_id", ctx.householdId);
  if (error) return falha(msgErro(error, "Não foi possível marcar a provisão como paga."));
  revalidarPlanejamento();
  return OK;
}

export async function excluirProvisao(id: string): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return SEM_SESSAO;
  const supabase = await createClient();
  const { error } = await supabase
    .from("provisoes")
    .delete()
    .eq("id", id)
    .eq("household_id", ctx.householdId);
  if (error) return falha(msgErro(error, "Não foi possível excluir a provisão."));
  revalidarPlanejamento();
  return OK;
}
