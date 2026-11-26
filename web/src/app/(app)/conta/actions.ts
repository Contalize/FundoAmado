"use server";

import { MSG_SEM_SESSAO } from "@/lib/actions";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext } from "@/lib/household";
import { salvarNomeExibicao } from "@/lib/perfil";
import { validarSenha } from "@/lib/senha";
import type { ActionResult } from "@/lib/actions";

export interface ContaState extends ActionResult {
  ok?: boolean;
}

export async function atualizarNome(_prev: ContaState, formData: FormData): Promise<ContaState> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { error: MSG_SEM_SESSAO };
  const displayName = String(formData.get("displayName") ?? "").trim();
  if (!displayName) return { error: "Informe seu nome." };

  const supabase = await createClient();
  const erro = await salvarNomeExibicao(supabase, ctx.userId, displayName);
  if (erro) return { error: erro };

  revalidatePath("/conta");
  revalidatePath("/", "layout"); // o nome aparece no header de todo (app)
  return { error: null, ok: true };
}

export async function trocarSenha(_prev: ContaState, formData: FormData): Promise<ContaState> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims.email === "string" ? data.claims.email : null;
  if (!email) return { error: MSG_SEM_SESSAO };

  const senhaAtual = String(formData.get("senhaAtual") ?? "");
  const novaSenha = String(formData.get("novaSenha") ?? "");
  const confirmarSenha = String(formData.get("confirmarSenha") ?? "");
  const senhaError = validarSenha(novaSenha, confirmarSenha);
  if (senhaError) return { error: senhaError };

  // Reautentica com a senha atual antes de trocar: sem isso, uma sessão esquecida aberta
  // (aparelho compartilhado) trocaria a senha sem provar que é o dono.
  const { error: reauthError } = await supabase.auth.signInWithPassword({
    email,
    password: senhaAtual,
  });
  if (reauthError) return { error: "Senha atual incorreta." };

  const { error } = await supabase.auth.updateUser({ password: novaSenha });
  if (error) return { error: "Não foi possível trocar a senha. Tente novamente." };

  // Senha nova = os outros aparelhos precisam entrar de novo (celular perdido, sessão esquecida aberta).
  await supabase.auth.signOut({ scope: "others" });
  return { error: null, ok: true };
}
