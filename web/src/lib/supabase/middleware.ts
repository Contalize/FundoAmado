import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Acessíveis sem sessão.
const PUBLIC_PATHS = ["/login", "/cadastro", "/esqueci-senha", "/redefinir-senha"];
// Dentre as públicas, essas mandam quem já está logado direto pro dashboard
// (não faz sentido logado ver tela de login/cadastro/recuperação de senha).
// "/redefinir-senha" fica de fora de propósito: o link de recuperação cria
// uma sessão válida, e é nela que o usuário precisa cair para trocar a senha.
const REDIRECT_IF_AUTHENTICATED = ["/login", "/cadastro", "/esqueci-senha"];

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: { secure: process.env.NODE_ENV === "production" },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  if (!user && !PUBLIC_PATHS.includes(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // Só navegação (GET). Um POST aqui é o envio do formulário (Server Action) de uma página aberta antes de a sessão
  // valer: o 307 refaria o POST em /dashboard, que responde HTML, e o Next mostra "An unexpected response was
  // received from the server". Passando, a action roda e faz o seu próprio redirect.
  if (user && request.method === "GET" && REDIRECT_IF_AUTHENTICATED.includes(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return response;
}
