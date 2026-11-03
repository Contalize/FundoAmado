"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { erroDoAceite, metadadosDoAceite, registrarAceite } from "@/lib/termos";
import type { ActionResult } from "@/lib/actions";

// Conta que não aceitou a versão vigente (criada antes dos termos, criada pelo painel, ou termos novos).
export async function aceitarTermos(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const aceiteError = erroDoAceite(formData);
  if (aceiteError) return { error: aceiteError };

  const supabase = await createClient();
  // Primeiro a prova (banco, hora do servidor); depois o atalho que o proxy lê.
  const erroProva = await registrarAceite(supabase);
  if (erroProva) return { error: erroProva };
  const { error } = await supabase.auth.updateUser({ data: metadadosDoAceite() });
  if (error) return { error: "Não foi possível registrar o aceite. Tente de novo." };
  // O proxy lê o aceite do token: sem renovar, o token antigo (sem o aceite) traria a pessoa de volta para cá.
  const { error: erroRenovar } = await supabase.auth.refreshSession();
  if (erroRenovar) return { error: "Aceite registrado, mas a sessão não renovou. Entre de novo." };

  redirect("/dashboard");
}
