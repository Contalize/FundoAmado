"use server";

import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext } from "@/lib/household";

export async function gerarConvite(): Promise<{ code?: string; error?: string }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { error: "Sessão inválida." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_invite", {
    target_household_id: ctx.householdId,
  });
  if (error) return { error: error.message };

  return { code: data as string };
}
