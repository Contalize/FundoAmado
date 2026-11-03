"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { msgErro } from "@/lib/erros";
import { salvarNomeExibicao } from "@/lib/perfil";
import { texto } from "@/lib/form";
import { getHouseholdContext } from "@/lib/household";
import { falha, type ActionResult } from "@/lib/actions";

export async function criarFamilia(
  _prevState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const displayName = texto(formData, "displayName");
  const familyName = texto(formData, "familyName");
  if (!displayName) return falha("Informe seu nome.");
  if (!familyName) return falha("Dê um nome pra família.");
  if (familyName.length > 80) return falha("O nome da família pode ter até 80 caracteres.");
  // Uma pessoa pertence a uma só família (o banco também garante, desde a 0016).
  if (await getHouseholdContext()) return falha("Você já pertence a uma família.");

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return falha("Não autenticado.");

  const nomeErro = await salvarNomeExibicao(supabase, data.claims.sub, displayName);
  if (nomeErro) return falha(nomeErro);

  const { error } = await supabase.rpc("create_household", { household_name: familyName });
  if (error) return falha(msgErro(error, "Não foi possível criar a família."));

  redirect("/dashboard");
}

export async function entrarComConvite(
  _prevState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const displayName = texto(formData, "displayName");
  const code = texto(formData, "code");
  if (!displayName) return falha("Informe seu nome.");
  if (!code) return falha("Informe o código do convite.");

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return falha("Não autenticado.");

  const nomeErro = await salvarNomeExibicao(supabase, data.claims.sub, displayName);
  if (nomeErro) return falha(nomeErro);

  const { error } = await supabase.rpc("accept_invite", { invite_code: code });
  // A RPC já explica o motivo ("família já tem 2 pessoas", "já pertence a uma família"...).
  if (error) return falha(msgErro(error, "Convite inválido ou expirado."));

  redirect("/dashboard");
}
