"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { msgErro } from "@/lib/erros";
import { ehUuid, porcentagem, texto } from "@/lib/form";
import { dataNaFaixa } from "@/lib/lancamentos";

const revalidar = () => {
  revalidatePath("/lancamentos/divisao");
  revalidatePath("/dashboard");
};

// "150", "150,5" ou "150.50": maior que zero, até 2 casas e dentro do numeric(12, 2) do banco. Sem separador de
// milhar: "1.500" seria lido como 1,5 em silêncio.
function lerValor(bruto: string): number | null {
  if (!/^\d{1,10}([.,]\d{1,2})?$/.test(bruto)) return null;
  const n = Number(bruto.replace(",", "."));
  return n > 0 ? n : null;
}

// "Fulano passou R$ X para ciclano". As duas pessoas vêm do formulário, mas só valem se forem da família do contexto.
export async function registrarAcerto(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const de = texto(formData, "de");
    const para = texto(formData, "para");
    const valor = lerValor(texto(formData, "valor"));
    const data = texto(formData, "data");
    const daFamilia = (id: string) => ctx.members.some((m) => m.id === id);
    if (!daFamilia(de) || !daFamilia(para)) return falha("Escolha duas pessoas da família.");
    if (de === para) return falha("Quem passa e quem recebe precisam ser pessoas diferentes.");
    if (valor === null) return falha("Informe um valor maior que zero, com até 2 casas.");
    if (!dataNaFaixa(data)) return falha("Informe uma data entre os anos 2000 e 2100.");

    const { error } = await supabase.from("acertos").insert({
      household_id: ctx.householdId,
      de_membro: de,
      para_membro: para,
      valor,
      data,
      created_by: ctx.userId,
    });
    if (error) return falha(msgErro(error, "Não foi possível registrar o acerto."));
    revalidar();
    return OK;
  });
}

// Acerto não se edita (0020): errou, exclui e registra de novo. A exclusão fica na auditoria.
export async function excluirAcerto(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Acerto inválido.");
    const { error } = await supabase.from("acertos").delete().eq("id", id).eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir o acerto."));
    revalidar();
    return OK;
  });
}

// A parte de cada pessoa (campo "parte_<id do membro>"), todas de uma vez. A soma é conferida em centavos de
// ponto percentual (33,33 + 66,67 = 100 sem erro de float); a RPC confere de novo e grava.
export async function salvarPartes(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const centesimos = ctx.members.map((m) => {
      const pct = porcentagem(formData.get(`parte_${m.id}`));
      return pct === null ? null : Math.round(pct * 100);
    });
    if (centesimos.some((c) => c === null)) return falha("Informe a parte de cada pessoa, de 0 a 100%.");
    if (centesimos.reduce<number>((s, c) => s + (c ?? 0), 0) !== 10000) return falha("As partes precisam somar 100%.");

    const { error } = await supabase.rpc("definir_partes", {
      p_membros: ctx.members.map((m) => m.id),
      p_partes: centesimos.map((c) => (c ?? 0) / 100),
    });
    if (error) return falha(msgErro(error, "Não foi possível salvar a regra."));
    revalidar();
    return OK;
  });
}
