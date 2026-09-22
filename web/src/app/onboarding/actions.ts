"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { msgErro } from "@/lib/erros";
import { salvarNomeExibicao } from "@/lib/perfil";

export interface OnboardingState {
  error: string | null;
}

export async function criarFamilia(
  _prevState: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const displayName = String(formData.get("displayName") ?? "").trim();
  const familyName = String(formData.get("familyName") ?? "").trim();
  if (!displayName) return { error: "Informe seu nome." };
  if (!familyName) return { error: "Dê um nome pra família." };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return { error: "Não autenticado." };

  const nomeErro = await salvarNomeExibicao(supabase, data.claims.sub, displayName);
  if (nomeErro) return { error: nomeErro };

  const { error } = await supabase.rpc("create_household", { household_name: familyName });
  if (error) return { error: msgErro(error, "Não foi possível criar a família.") };

  redirect("/dashboard");
}

export async function entrarComConvite(
  _prevState: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const displayName = String(formData.get("displayName") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  if (!displayName) return { error: "Informe seu nome." };
  if (!code) return { error: "Informe o código do convite." };

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return { error: "Não autenticado." };

  const nomeErro = await salvarNomeExibicao(supabase, data.claims.sub, displayName);
  if (nomeErro) return { error: nomeErro };

  const { error } = await supabase.rpc("accept_invite", { invite_code: code });
  // A RPC já explica o motivo ("família já tem 2 pessoas", "já pertence a uma família"...).
  if (error) return { error: msgErro(error, "Convite inválido ou expirado.") };

  redirect("/dashboard");
}
