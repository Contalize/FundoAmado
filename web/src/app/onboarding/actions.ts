"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export interface OnboardingState {
  error: string | null;
}

async function salvarNomeExibicao(displayName: string): Promise<string | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return "Não autenticado.";

  const { error } = await supabase
    .from("profiles")
    .upsert({ id: user.id, display_name: displayName });
  return error?.message ?? null;
}

export async function criarFamilia(
  _prevState: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const displayName = String(formData.get("displayName") ?? "").trim();
  const familyName = String(formData.get("familyName") ?? "").trim();
  if (!displayName) return { error: "Informe seu nome." };
  if (!familyName) return { error: "Dê um nome pra família." };

  const profileError = await salvarNomeExibicao(displayName);
  if (profileError) return { error: profileError };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_household", { household_name: familyName });
  if (error) return { error: error.message };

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

  const profileError = await salvarNomeExibicao(displayName);
  if (profileError) return { error: profileError };

  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_invite", { invite_code: code });
  if (error) return { error: "Convite inválido ou expirado." };

  redirect("/dashboard");
}
