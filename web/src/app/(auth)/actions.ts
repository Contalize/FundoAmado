"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { validarSenha } from "@/lib/senha";
import { COOKIE_RECOVERY, RECOVERY_PATH, cookieRecuperacaoValido } from "@/lib/recovery-cookie";
import { erroDoAceite, metadadosDoAceite } from "@/lib/termos";
import type { ActionResult } from "@/lib/actions";

export interface AuthState extends ActionResult {
  // cadastro/esqueci-senha: e-mail enviado, troca o formulário pela tela de sucesso.
  sent?: boolean;
}

// Origem confiável pra montar o link do e-mail (Site URL/Redirect URLs do painel do Supabase
// precisam cobrir esse host). Sem window.location aqui: as actions rodam no servidor.
//
// SITE_URL, se definida, tem prioridade sobre o cabeçalho Host da requisição — em produção
// atrás de um proxy que repasse Host de terceiros sem validar, o header sozinho deixaria
// alguém pedir recuperação de senha com um Host forjado e receber o token de outra pessoa
// (o link do e-mail apontaria pro domínio forjado). Sem a env var, só o `npm run dev` local cai
// no header; em produção a falta dela é erro de configuração, não um fallback silencioso.
async function origem(): Promise<string> {
  if (process.env.SITE_URL) return process.env.SITE_URL;
  if (process.env.NODE_ENV === "production") throw new Error("SITE_URL ausente em produção.");
  const h = await headers();
  const proto = h.get("x-forwarded-proto") ?? (process.env.NODE_ENV === "development" ? "http" : "https");
  return `${proto}://${h.get("host")}`;
}

export async function entrar(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  // O Supabase só diz "não confirmado" depois de conferir a senha: quem não sabe a senha vê a mensagem genérica.
  if (error?.code === "email_not_confirmed") {
    return { error: "Falta confirmar seu e-mail: abra o link que enviamos no cadastro (veja também o spam)." };
  }
  if (error) return { error: "E-mail ou senha inválidos." };

  redirect("/dashboard");
}

export async function cadastrar(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const displayName = String(formData.get("displayName") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  if (!displayName) return { error: "Informe seu nome." };
  if (displayName.length > 60) return { error: "O nome pode ter até 60 caracteres." };
  const senhaError = validarSenha(password, confirmPassword);
  if (senhaError) return { error: senhaError };
  const aceiteError = erroDoAceite(formData);
  if (aceiteError) return { error: aceiteError };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    // O nome volta como sugestão no onboarding; o aceite (versão + hora do servidor) é o registro da LGPD.
    options: {
      emailRedirectTo: `${await origem()}/onboarding`,
      data: { display_name: displayName, ...metadadosDoAceite() },
    },
  });

  if (error) {
    // Com a confirmação de e-mail ligada no painel (recomendado), e-mail já cadastrado não
    // cai aqui: o Supabase responde sucesso do mesmo jeito (proteção contra enumeração) e
    // segue pro "sent" abaixo. Esse código só aparece com a confirmação desligada.
    if (error.code === "user_already_exists") return { error: "Esse e-mail já tem uma conta." };
    return { error: "Não foi possível criar a conta. Tente novamente." };
  }

  if (data.session) {
    redirect("/onboarding");
  }
  return { error: null, sent: true };
}

export async function pedirRecuperacao(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await origem()}/redefinir-senha`,
  });
  // O Supabase responde sucesso mesmo pra e-mail sem conta (mesma proteção contra
  // enumeração); um erro aqui é infra (rede, rate limit), não "e-mail não existe".
  if (error) return { error: "Não foi possível enviar o e-mail. Tente novamente." };
  return { error: null, sent: true };
}

export async function redefinirSenha(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const cookieStore = await cookies();
  const supabase = await createClient();
  // Sem o cookie (assinado e preso a este usuário) do link de recuperação, qualquer sessão logada trocaria a
  // senha sem digitar a atual (ver src/app/auth/confirm/route.ts e src/lib/recovery-cookie.ts).
  const { data: claims } = await supabase.auth.getClaims();
  if (!cookieRecuperacaoValido(cookieStore.get(COOKIE_RECOVERY)?.value, claims?.claims.sub)) {
    return { error: 'Esse link não é mais válido. Peça um novo em "Esqueci minha senha".' };
  }

  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  const senhaError = validarSenha(password, confirmPassword);
  if (senhaError) return { error: senhaError };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return { error: 'Não foi possível redefinir a senha. Peça um novo link em "Esqueci minha senha".' };
  }

  // Quem redefiniu a senha costuma ter perdido o controle de algum aparelho: encerra as OUTRAS sessões.
  await supabase.auth.signOut({ scope: "others" });
  // Mesmo caminho da gravação: sem ele o navegador guarda o cookie antigo por mais 10 minutos.
  cookieStore.delete({ name: COOKIE_RECOVERY, path: RECOVERY_PATH });
  redirect("/dashboard");
}
