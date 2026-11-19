"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext } from "@/lib/household";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { ehUuid } from "@/lib/form";
import { msgErro } from "@/lib/erros";
import { BUCKET_COMPROVANTES, caminhoValido } from "@/lib/comprovantes";

// O envio do arquivo é feito pelo navegador direto ao Storage (foto de celular passa do limite de
// corpo de uma server action). Aqui só se grava o caminho no lançamento e se apaga o que sobrou.
// Três camadas valem ao mesmo tempo: policy do Storage (só lançamento visível), constraint do banco
// (caminho = família/lançamento/arquivo) e a conferência abaixo.

export async function registrarComprovante(lancamentoId: string, caminho: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(lancamentoId) || !caminhoValido(caminho, ctx.householdId, lancamentoId)) {
      return falha("Comprovante inválido.");
    }
    const { data: atual } = await supabase
      .from("lancamentos")
      .select("anexo_path")
      .eq("id", lancamentoId)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{ anexo_path: string | null }>();
    if (!atual) return falha("Lançamento não encontrado.");

    const { error } = await supabase
      .from("lancamentos")
      .update({ anexo_path: caminho })
      .eq("id", lancamentoId)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível anexar o comprovante."));

    // Trocar = o arquivo novo já está no lugar; o antigo não serve mais.
    if (atual.anexo_path && atual.anexo_path !== caminho) {
      await supabase.storage.from(BUCKET_COMPROVANTES).remove([atual.anexo_path]);
    }
    revalidatePath("/lancamentos");
    return OK;
  });
}

export async function removerComprovante(lancamentoId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(lancamentoId)) return falha("Lançamento inválido.");
    const { data: atual, error: erroLeitura } = await supabase
      .from("lancamentos")
      .select("anexo_path")
      .eq("id", lancamentoId)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{ anexo_path: string | null }>();
    // Falha de leitura não é "não tinha comprovante".
    if (erroLeitura) return falha(msgErro(erroLeitura, "Não foi possível remover o comprovante."));
    if (!atual?.anexo_path) return OK;

    // Primeiro solta o vínculo; se apagar o arquivo falhar, sobra um arquivo solto, nunca um link quebrado.
    const { data: soltos, error } = await supabase
      .from("lancamentos")
      .update({ anexo_path: null })
      .eq("id", lancamentoId)
      .eq("household_id", ctx.householdId)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível remover o comprovante."));
    if (!soltos?.length) return falha("Lançamento não encontrado. Recarregue a página.");
    await supabase.storage.from(BUCKET_COMPROVANTES).remove([atual.anexo_path]);
    revalidatePath("/lancamentos");
    return OK;
  });
}

// Link que vale 2 minutos (o bucket é privado): feito na hora do toque, nunca guardado.
export async function urlDoComprovante(lancamentoId: string): Promise<{ url: string | null; error: string | null }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { url: null, error: "Sua sessão expirou. Entre de novo." };
  if (!ehUuid(lancamentoId)) return { url: null, error: "Lançamento inválido." };
  const supabase = await createClient();
  const { data: atual } = await supabase
    .from("lancamentos")
    .select("anexo_path")
    .eq("id", lancamentoId)
    .eq("household_id", ctx.householdId)
    .maybeSingle<{ anexo_path: string | null }>();
  if (!atual?.anexo_path) return { url: null, error: "Este lançamento não tem comprovante." };

  const { data, error } = await supabase.storage.from(BUCKET_COMPROVANTES).createSignedUrl(atual.anexo_path, 120);
  if (error || !data) return { url: null, error: "Não foi possível abrir o comprovante." };
  return { url: data.signedUrl, error: null };
}
