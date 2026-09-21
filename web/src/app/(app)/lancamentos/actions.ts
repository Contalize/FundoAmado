"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext } from "@/lib/household";
import { hojeSP } from "@/lib/periodo";
import { msgErro } from "@/lib/erros";
import {
  categoriaServeTipo,
  gerarParcelas,
  validarLancamento,
  type LancamentoFormInput,
} from "@/lib/lancamentos";
import type { ResponsavelTipo, StatusPagamento, TipoLancamento } from "@/lib/supabase/types";

export interface LancamentoActionState {
  error: string | null;
}

// O gasto de um projeto é a soma dos lançamentos ligados a ele.
function revalidarProjetos() {
  revalidatePath("/projetos");
  revalidatePath("/projetos/[id]", "page");
}

// Gasto individual é sempre do próprio usuário (memberId vem do contexto, não do form).
function parseFormInput(formData: FormData, memberId: string): LancamentoFormInput {
  const respType = String(formData.get("respType") ?? "member") as ResponsavelTipo;
  return {
    data: String(formData.get("data") ?? ""),
    descricao: String(formData.get("descricao") ?? "").trim(),
    categoriaId: String(formData.get("categoriaId") ?? ""),
    formaPagamentoId: String(formData.get("formaPagamentoId") ?? ""),
    tipo: String(formData.get("tipo") ?? "Despesa") as TipoLancamento,
    respType,
    respMemberId: respType === "member" ? memberId : null,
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

// A tela só oferece categoria e forma da família e do tipo certos, mas o POST pode mandar
// qualquer id. `existente` (edição) dispensa a checagem de tipo enquanto categoria e tipo não
// mudam: senão um lançamento antigo com categoria fora do tipo nunca mais poderia ser editado.
async function conferirReferencias(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  input: LancamentoFormInput,
  existente?: { categoria_id: string; tipo: TipoLancamento },
): Promise<string | null> {
  const [{ data: categoria }, { data: forma }] = await Promise.all([
    supabase
      .from("categorias")
      .select("nivel1")
      .eq("id", input.categoriaId)
      .eq("household_id", householdId)
      .maybeSingle<{ nivel1: string }>(),
    supabase
      .from("formas_pagamento")
      .select("id")
      .eq("id", input.formaPagamentoId)
      .eq("household_id", householdId)
      .maybeSingle(),
  ]);
  if (!categoria) return "Categoria inválida.";
  if (!forma) return "Forma de pagamento inválida.";

  const inalterado =
    existente?.categoria_id === input.categoriaId && existente.tipo === input.tipo;
  if (!inalterado && !categoriaServeTipo(categoria.nivel1, input.tipo)) {
    return "Essa categoria não serve para esse tipo de lançamento.";
  }
  return null;
}

export async function criarLancamento(
  _prevState: LancamentoActionState,
  formData: FormData,
): Promise<LancamentoActionState> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { error: "Sessão inválida." };

  const input = parseFormInput(formData, ctx.memberId);
  const erro = validarLancamento(input);
  if (erro) return { error: erro };
  const projetoId = String(formData.get("projetoId") ?? "") || null;

  const supabase = await createClient();
  const refErro = await conferirReferencias(supabase, ctx.householdId, input);
  if (refErro) return { error: refErro };
  // Receita não parcela (o form nem mostra o campo); aqui fecha a porta pra quem forjar o POST.
  const parcelas =
    input.tipo === "Receita" ? 1 : Math.max(1, Math.min(48, Math.floor(input.parcelas || 1)));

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
    // Só quando há projeto: sem ele o insert não depende da coluna (0004).
    ...(projetoId ? { projeto_id: projetoId } : {}),
  };

  if (parcelas <= 1) {
    const { error } = await supabase.from("lancamentos").insert({
      ...base,
      data: input.data,
      valor: input.valor,
      data_pagamento: input.dataPagamento || input.data,
      status_pagamento: input.statusPagamento,
    });
    if (error) return { error: msgErro(error, "Não foi possível salvar o lançamento.") };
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
    if (error) return { error: msgErro(error, "Não foi possível salvar o lançamento.") };
  }

  revalidatePath("/dashboard");
  revalidatePath("/historico");
  revalidarProjetos();
  redirect("/historico");
}

export async function editarLancamento(
  id: string,
  _prevState: LancamentoActionState,
  formData: FormData,
): Promise<LancamentoActionState> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { error: "Sessão inválida." };

  const input = parseFormInput(formData, ctx.memberId);
  const erro = validarLancamento(input);
  if (erro) return { error: erro };

  const supabase = await createClient();
  const { data: existente } = await supabase
    .from("lancamentos")
    .select("categoria_id, tipo")
    .eq("id", id)
    .eq("household_id", ctx.householdId)
    .maybeSingle<{ categoria_id: string; tipo: TipoLancamento }>();
  if (!existente) return { error: "Lançamento não encontrado." };
  const refErro = await conferirReferencias(supabase, ctx.householdId, input, existente);
  if (refErro) return { error: refErro };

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
      // Campo ausente = form sem projetos (não mexe); presente e vazio = desliga o vínculo.
      ...(formData.has("projetoId")
        ? { projeto_id: String(formData.get("projetoId") ?? "") || null }
        : {}),
    })
    .eq("id", id)
    .eq("household_id", ctx.householdId);

  if (error) return { error: msgErro(error, "Não foi possível salvar o lançamento.") };

  revalidatePath("/dashboard");
  revalidatePath("/historico");
  revalidarProjetos();
  redirect("/historico");
}

export async function excluirLancamento(id: string) {
  const ctx = await getHouseholdContext();
  if (!ctx) return;
  const supabase = await createClient();
  await supabase.from("lancamentos").delete().eq("id", id).eq("household_id", ctx.householdId);
  revalidatePath("/dashboard");
  revalidatePath("/historico");
  revalidarProjetos();
}

export async function marcarComoPago(id: string) {
  const ctx = await getHouseholdContext();
  if (!ctx) return;
  const supabase = await createClient();
  await supabase
    .from("lancamentos")
    .update({ status_pagamento: "Pago", data_pagamento: hojeSP() })
    .eq("id", id)
    .eq("household_id", ctx.householdId);
  revalidatePath("/dashboard");
  revalidatePath("/historico");
}
