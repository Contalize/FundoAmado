"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext } from "@/lib/household";
import {
  gerarParcelas,
  validarLancamento,
  type LancamentoFormInput,
} from "@/lib/lancamentos";
import type { ResponsavelTipo, StatusPagamento, TipoLancamento } from "@/lib/supabase/types";

export interface LancamentoActionState {
  error: string | null;
}

function parseFormInput(formData: FormData): LancamentoFormInput {
  const respType = String(formData.get("respType") ?? "member") as ResponsavelTipo;
  return {
    data: String(formData.get("data") ?? ""),
    descricao: String(formData.get("descricao") ?? "").trim(),
    categoriaId: String(formData.get("categoriaId") ?? ""),
    formaPagamentoId: String(formData.get("formaPagamentoId") ?? ""),
    tipo: String(formData.get("tipo") ?? "Despesa") as TipoLancamento,
    respType,
    respMemberId:
      respType === "member" ? String(formData.get("respMemberId") ?? "") || null : null,
    splitPct: respType === "casal" ? Number(formData.get("splitPct") ?? 50) : null,
    valor: Number(formData.get("valor") ?? 0),
    conta: String(formData.get("conta") ?? "").trim(),
    obs: String(formData.get("obs") ?? "").trim(),
    fornecedor: String(formData.get("fornecedor") ?? "").trim(),
    dataPagamento: String(formData.get("dataPagamento") ?? ""),
    statusPagamento: String(formData.get("statusPagamento") ?? "Pago") as StatusPagamento,
    parcelas: Number(formData.get("parcelas") ?? 1),
  };
}

export async function criarLancamento(
  _prevState: LancamentoActionState,
  formData: FormData,
): Promise<LancamentoActionState> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { error: "Sessão inválida." };

  const input = parseFormInput(formData);
  const erro = validarLancamento(input);
  if (erro) return { error: erro };

  const supabase = await createClient();
  const parcelas = Math.max(1, Math.min(48, Math.floor(input.parcelas || 1)));

  const base = {
    household_id: ctx.householdId,
    descricao: input.descricao,
    categoria_id: input.categoriaId,
    forma_pagamento_id: input.formaPagamentoId,
    tipo: input.tipo,
    resp_type: input.respType,
    resp_member_id: input.respType === "member" ? input.respMemberId : null,
    split_pct: input.respType === "casal" ? input.splitPct : null,
    conta: input.conta || null,
    obs: input.obs || null,
    fornecedor: input.fornecedor || null,
    created_by: ctx.userId,
  };

  if (parcelas <= 1) {
    const { error } = await supabase.from("lancamentos").insert({
      ...base,
      data: input.data,
      valor: input.valor,
      data_pagamento: input.dataPagamento || input.data,
      status_pagamento: input.statusPagamento,
    });
    if (error) return { error: error.message };
  } else {
    const dataCompra = new Date(`${input.data}T12:00:00`);
    const dataPagamentoBase = input.dataPagamento
      ? new Date(`${input.dataPagamento}T12:00:00`)
      : undefined;
    const grupo = crypto.randomUUID();
    const rows = gerarParcelas(input.valor, parcelas, dataCompra, dataPagamentoBase).map((p) => ({
      ...base,
      data: p.data,
      valor: p.valor,
      data_pagamento: p.dataPagamento,
      status_pagamento: "A Pagar" as StatusPagamento,
      parcela_grupo_id: grupo,
      parcela_num: p.parcelaNum,
      parcela_total: p.parcelaTotal,
    }));
    const { error } = await supabase.from("lancamentos").insert(rows);
    if (error) return { error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/historico");
  redirect("/historico");
}

export async function editarLancamento(
  id: string,
  _prevState: LancamentoActionState,
  formData: FormData,
): Promise<LancamentoActionState> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { error: "Sessão inválida." };

  const input = parseFormInput(formData);
  const erro = validarLancamento(input);
  if (erro) return { error: erro };

  const supabase = await createClient();
  const { error } = await supabase
    .from("lancamentos")
    .update({
      data: input.data,
      descricao: input.descricao,
      categoria_id: input.categoriaId,
      forma_pagamento_id: input.formaPagamentoId,
      tipo: input.tipo,
      resp_type: input.respType,
      resp_member_id: input.respType === "member" ? input.respMemberId : null,
      split_pct: input.respType === "casal" ? input.splitPct : null,
      valor: input.valor,
      conta: input.conta || null,
      obs: input.obs || null,
      fornecedor: input.fornecedor || null,
      data_pagamento: input.dataPagamento || input.data,
      status_pagamento: input.statusPagamento,
    })
    .eq("id", id)
    .eq("household_id", ctx.householdId);

  if (error) return { error: error.message };

  revalidatePath("/dashboard");
  revalidatePath("/historico");
  redirect("/historico");
}

export async function excluirLancamento(id: string) {
  const ctx = await getHouseholdContext();
  if (!ctx) return;
  const supabase = await createClient();
  await supabase.from("lancamentos").delete().eq("id", id).eq("household_id", ctx.householdId);
  revalidatePath("/dashboard");
  revalidatePath("/historico");
}

export async function marcarComoPago(id: string) {
  const ctx = await getHouseholdContext();
  if (!ctx) return;
  const supabase = await createClient();
  await supabase
    .from("lancamentos")
    .update({ status_pagamento: "Pago", data_pagamento: new Date().toISOString().slice(0, 10) })
    .eq("id", id)
    .eq("household_id", ctx.householdId);
  revalidatePath("/dashboard");
  revalidatePath("/historico");
}
