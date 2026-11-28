"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { siteUrlDeProducao } from "@/lib/links-de-auth";
import { validarSenha } from "@/lib/senha";
import {
  COOKIE_RECOVERY,
  RECOVERY_MAX_AGE,
  RECOVERY_PATH,
  cookieRecuperacaoValido,
  criarCookieRecuperacao,
  segredoRecuperacao,
} from "@/lib/recovery-cookie";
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
  if (process.env.NODE_ENV === "production") {
    // Em produção o endereço do e-mail tem de ser o do site: https, sem caminho e nunca localhost (o link de recuperação
    // que apontava para o computador de quem configurou já aconteceu). Valor ruim para o envio, em vez de mandar link inútil.
    const site = siteUrlDeProducao(process.env.SITE_URL);
    if (!site) throw new Error("SITE_URL ausente ou inválida em produção (precisa ser https e não localhost).");
    return site;
  }
  if (process.env.SITE_URL) return process.env.SITE_URL;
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

  // SITE_URL ruim em produção: não cria a conta nem manda e-mail de confirmação com link que não abre (o motivo vai ao log).
  let site: string;
  try {
    site = await origem();
  } catch (e) {
    console.error("cadastrar:", e instanceof Error ? e.message : e);
    return { error: "Não foi possível criar a conta agora. Tente novamente em alguns minutos." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    // O nome volta como sugestão no onboarding; o aceite (versão + hora do servidor) é o registro da LGPD.
    options: {
      // Passa por /auth/confirm: com o template padrão do Supabase o link volta com um `code`, e é lá que ele
      // vira sessão. Direto em /onboarding a pessoa chegava sem sessão e caía no login.
      emailRedirectTo: `${site}/auth/confirm?next=/onboarding`,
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

  // SITE_URL ruim em produção: não manda e-mail com link que não abre. A pessoa vê a mensagem genérica; o motivo vai ao log.
  let site: string;
  try {
    site = await origem();
  } catch (e) {
    console.error("pedirRecuperacao:", e instanceof Error ? e.message : e);
    return { error: "Não foi possível enviar o e-mail. Tente novamente em alguns minutos." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    // Vale para o template padrão do Supabase, que devolve a pessoa aqui com um `code`. O template do README
    // (token_hash) já aponta para /auth/confirm e ignora este endereço.
    redirectTo: `${site}/auth/confirm?next=${RECOVERY_PATH}`,
  });
  // O Supabase responde sucesso mesmo pra e-mail sem conta (mesma proteção contra
  // enumeração); um erro aqui é infra (rede, rate limit), não "e-mail não existe".
  // Pedido repetido em menos de um minuto: o Supabase só recusa para e-mail que TEM conta. Mostrar erro aqui
  // contaria isso a quem testa e-mails; a tela de "enviado" já manda usar o e-mail mais recente e ver o spam.
  if (error?.code === "over_email_send_rate_limit") return { error: null, sent: true };
  if (error) return { error: "Não foi possível enviar o e-mail. Tente novamente." };
  return { error: null, sent: true };
}

const LINK_DE_SENHA_INVALIDO = 'Esse link não é mais válido. Peça um novo em "Esqueci minha senha".';

export async function redefinirSenha(_prev: AuthState, formData: FormData): Promise<AuthState> {
  // A senha é conferida ANTES de gastar o link: um erro de digitação não pode custar um e-mail novo.
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");
  const senhaError = validarSenha(password, confirmPassword);
  if (senhaError) return { error: senhaError };

  const cookieStore = await cookies();
  const supabase = await createClient();
  // Sem o cookie (assinado e preso a este usuário) do link de recuperação, qualquer sessão logada trocaria a
  // senha sem digitar a atual (ver src/app/auth/confirm/route.ts e src/lib/recovery-cookie.ts).
  const { data: claims } = await supabase.auth.getClaims();
  if (!cookieRecuperacaoValido(cookieStore.get(COOKIE_RECOVERY)?.value, claims?.claims.sub)) {
    // Link com token_hash: é aqui, no envio, que ele é conferido (uso único; ver /auth/confirm). O tipo é fixo
    // em "recovery": um link de confirmação de cadastro não serve para trocar senha.
    const tokenHash = String(formData.get("token_hash") ?? "");
    if (!tokenHash) return { error: LINK_DE_SENHA_INVALIDO };
    // Erro de configuração (sem o segredo) tem de aparecer ANTES do verifyOtp: ele consome o link de uso único.
    segredoRecuperacao();
    const { data, error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    if (error || !data.user) return { error: LINK_DE_SENHA_INVALIDO };
    // O link já foi gasto: se a troca abaixo falhar (senha recusada), o cookie deixa tentar de novo por 10 minutos.
    cookieStore.set(COOKIE_RECOVERY, criarCookieRecuperacao(data.user.id), {
      httpOnly: true,
      secure: process.env.NODE_ENV !== "development",
      sameSite: "lax",
      path: RECOVERY_PATH,
      maxAge: RECOVERY_MAX_AGE,
    });
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error?.code === "same_password") return { error: "A senha nova precisa ser diferente da atual." };
  if (error?.code === "weak_password") {
    return { error: "Essa senha é fraca ou já apareceu em vazamentos. Escolha outra." };
  }
  if (error) {
    return { error: 'Não foi possível redefinir a senha. Peça um novo link em "Esqueci minha senha".' };
  }

  // Quem redefiniu a senha costuma ter perdido o controle de algum aparelho: encerra as OUTRAS sessões.
  await supabase.auth.signOut({ scope: "others" });
  // Mesmo caminho da gravação: sem ele o navegador guarda o cookie antigo por mais 10 minutos.
  cookieStore.delete({ name: COOKIE_RECOVERY, path: RECOVERY_PATH });
  redirect("/dashboard");
}
