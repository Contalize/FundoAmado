"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext } from "@/lib/household";
import { msgErro } from "@/lib/erros";
import { ehUuid } from "@/lib/form";
import { falha, OK, type ActionResult } from "@/lib/actions";

// ActionResult como as outras actions: o cliente usa o mesmo chamarAction.
export async function gerarConvite(): Promise<ActionResult & { code?: string }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return falha("Sua sessão expirou. Entre de novo.");

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_invite", {
    target_household_id: ctx.householdId,
  });
  if (error) return falha(msgErro(error, "Não foi possível gerar o convite."));

  revalidatePath("/convites");
  return { ...OK, code: data as string };
}

// Também serve para remover convite expirado; a RPC só apaga convite não usado.
export async function revogarConvite(inviteId: string): Promise<{ error: string | null }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { error: "Sua sessão expirou. Entre de novo." };
  if (!ehUuid(inviteId)) return { error: "Convite inválido." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_invite", {
    target_household_id: ctx.householdId,
    invite_id: inviteId,
  });
  if (error) return { error: msgErro(error, "Não foi possível revogar o convite.") };

  revalidatePath("/convites");
  return { error: null };
}
