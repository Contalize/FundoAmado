import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { COOKIE_RECOVERY, RECOVERY_MAX_AGE } from "@/lib/recovery-cookie";

// Handler dos links de confirmação de cadastro e de recuperação de senha
// enviados por e-mail pelo Supabase Auth. Requer que os templates de e-mail
// no painel do Supabase apontem para cá (ver README.md).
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  // Só caminho interno: `${origin}${next}` com "@evil.com" ou ".evil.com" viraria outro domínio.
  const nextParam = searchParams.get("next") ?? "";
  const next = nextParam.startsWith("/") ? nextParam : "/dashboard";

  if (token_hash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    if (!error) {
      const response = NextResponse.redirect(`${origin}${next}`);
      // Só esse link recém-verificado autoriza /redefinir-senha a trocar a senha sem pedir
      // a atual (ver src/lib/recovery-cookie.ts) — sem isso, qualquer sessão logada poderia.
      if (type === "recovery") {
        response.cookies.set(COOKIE_RECOVERY, "1", {
          httpOnly: true,
          secure: process.env.NODE_ENV !== "development",
          sameSite: "lax",
          path: "/redefinir-senha",
          maxAge: RECOVERY_MAX_AGE,
        });
      }
      return response;
    }
  }

  return NextResponse.redirect(`${origin}/login?erro=link-invalido`);
}
