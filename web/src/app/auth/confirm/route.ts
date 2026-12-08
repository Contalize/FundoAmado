import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  COOKIE_RECOVERY,
  RECOVERY_MAX_AGE,
  RECOVERY_PATH,
  criarCookieRecuperacao,
  segredoRecuperacao,
} from "@/lib/recovery-cookie";

// Handler dos links de confirmação de cadastro e de recuperação de senha enviados por e-mail pelo Supabase Auth.
// Aceita os dois formatos de link (14/11/2026: o painel estava com o template padrão e toda recuperação caía em
// "Link expirado"):
// - `token_hash` + `type`: template apontando para cá (README.md). Funciona em qualquer aparelho.
// - `code`: template padrão do Supabase (PKCE). O Supabase confere o link e devolve um código, que só vale no
//   navegador que fez o pedido (é nele que está o cookie do verificador).
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  // Só caminho interno: `${origin}${next}` com "@evil.com" ou ".evil.com" viraria outro domínio.
  const nextParam = searchParams.get("next") ?? "";
  const next = nextParam.startsWith("/") ? nextParam : "/dashboard";
  const recuperacao = type === "recovery" || next === RECOVERY_PATH;
  // Link que falhou: quem queria trocar a senha cai onde pede outro link; os demais, no login.
  const falha = NextResponse.redirect(`${origin}${recuperacao ? "/esqueci-senha" : "/login"}?erro=link-invalido`);

  const comCookieDeRecuperacao = (usuario: string) => {
    const response = NextResponse.redirect(`${origin}${RECOVERY_PATH}`);
    // Só esse link recém-verificado autoriza a tela /redefinir-senha a trocar a senha sem pedir
    // a atual (ver src/lib/recovery-cookie.ts, que também diz o que o cookie NÃO protege).
    // O valor é assinado e preso ao usuário que acabou de entrar pelo link.
    response.cookies.set(COOKIE_RECOVERY, criarCookieRecuperacao(usuario), {
      httpOnly: true,
      secure: process.env.NODE_ENV !== "development",
      sameSite: "lax",
      path: RECOVERY_PATH,
      maxAge: RECOVERY_MAX_AGE,
    });
    return response;
  };

  if (token_hash && type === "recovery") {
    // NÃO confere o link aqui: ele é de uso único, e o leitor de e-mail (Outlook, antivírus) abre os links antes
    // da pessoa para checá-los. O token só é gasto quando ela envia a senha nova (action `redefinirSenha`).
    return NextResponse.redirect(`${origin}${RECOVERY_PATH}?token_hash=${encodeURIComponent(token_hash)}`);
  }

  if (token_hash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    if (error) return falha;
    // Confirma o e-mail mas não deixa a sessão aberta (login CSRF): o token_hash não está preso a este navegador, e quem
    // recebesse o link de outra pessoa entraria na conta dela. A senha prova de quem é a conta; quem não tem família
    // ainda vai do /dashboard para o /onboarding.
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.redirect(`${origin}/login?confirmado=1`);
  }

  if (code) {
    // Erro de configuração (sem o segredo) tem de aparecer ANTES da troca: ela consome o código de uso único.
    // Sempre, e não só com next=/redefinir-senha: quem decide o cookie é o `redirectType`, logo abaixo.
    segredoRecuperacao();
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) return falha;
    // `redirectType` vem do verificador que o próprio app gravou ao pedir a recuperação; só ele dá o cookie.
    // O `next` da URL não basta: qualquer link de confirmação poderia trazê-lo.
    // (O tipo publicado de exchangeCodeForSession não declara o campo; ele vem na resposta desde a auth-js 2.x.)
    const { redirectType } = data as { redirectType?: string | null };
    if (redirectType === "recovery") return comCookieDeRecuperacao(data.user.id);
    return NextResponse.redirect(`${origin}${next === RECOVERY_PATH ? "/dashboard" : next}`);
  }

  // Sem token nem código: link cortado, ou o Supabase recusou (vencido, já usado) e devolveu `error_code`.
  return falha;
}
