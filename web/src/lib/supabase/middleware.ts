import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ACEITE_PATH, aceitouTermosVigentes } from "@/lib/termos";
import { MODULOS_PATH, modulosEscolhidos } from "@/lib/modulos";
import { destinoDoLinkDeAuth } from "@/lib/links-de-auth";

// Acessíveis sem sessão (os textos legais também: o cadastro os linka antes de existir conta). "/" é a página que
// apresenta o app (texto fixo, sem dado nenhum).
const PUBLIC_PATHS = ["/", "/login", "/cadastro", "/esqueci-senha", "/redefinir-senha", "/termos", "/privacidade"];
// Dentre as públicas, essas mandam quem já está logado direto pro dashboard
// (não faz sentido logado ver a apresentação nem a tela de login/cadastro/recuperação de senha).
// "/redefinir-senha" fica de fora de propósito: o link de recuperação cria
// uma sessão válida, e é nela que o usuário precisa cair para trocar a senha.
const REDIRECT_IF_AUTHENTICATED = ["/", "/login", "/cadastro", "/esqueci-senha"];

// O token do navegador diz "sem escolha de módulos", mas a escolha pode já estar salva: a action grava e renova a sessão,
// e o cookie novo às vezes não chega ao navegador (visto em 26/11/2026 logo depois de entrar, com a tela aberta por
// navegação interna). Sem esta conferência a pessoa voltaria para "Vamos começar" a cada página. getUser() só lê.
async function escolhaNaoSalva(supabase: ReturnType<typeof createServerClient>): Promise<boolean> {
  const { data } = await supabase.auth.getUser();
  return modulosEscolhidos(data.user?.user_metadata) === null;
}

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

  // getClaims() renova o token vencido (grava os cookies acima) e confere a assinatura com a chave pública do
  // projeto (ES256), guardada em cache no processo: sem ida ao Supabase a cada troca de página (getUser() custava
  // de 170 a 770 ms daqui do Brasil). Troca aceita em 03/11/2026: sessão encerrada em outro aparelho ainda abre
  // páginas e executa ações até o token vencer (até 1 h), como a API de dados já aceitava.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims ?? null;

  const pathname = request.nextUrl.pathname;

  // Todo redirect leva os cookies que o getClaims() acabou de renovar: sem eles, o navegador seguiria com o refresh
  // token antigo (já trocado) e, fora da janela de reuso do Supabase, a sessão cairia.
  const redirecionar = (destino: string, limparBusca = false) => {
    const url = request.nextUrl.clone();
    url.pathname = destino;
    if (limparBusca) url.search = "";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  // Link de e-mail do Supabase que caiu na raiz ou em /login (Site URL ou Redirect URLs do painel fora do esperado): vai para
  // /auth/confirm, que consome o código. Antes do redirect de quem já está logado, que descartaria a query.
  if (request.method === "GET") {
    const destino = destinoDoLinkDeAuth(pathname, request.nextUrl.searchParams);
    if (destino) {
      const url = request.nextUrl.clone();
      url.pathname = "/auth/confirm";
      url.search = destino.slice(destino.indexOf("?"));
      const redirect = NextResponse.redirect(url);
      response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
  }

  if (!user && !PUBLIC_PATHS.includes(pathname)) {
    return redirecionar("/login");
  }

  // Só navegação (GET). Um POST aqui é o envio do formulário (Server Action) de uma página aberta antes de a sessão
  // valer: o 307 refaria o POST em /dashboard, que responde HTML, e o Next mostra "An unexpected response was
  // received from the server". Passando, a action roda e faz o seu próprio redirect.
  if (user && request.method === "GET" && REDIRECT_IF_AUTHENTICATED.includes(pathname)) {
    return redirecionar("/dashboard");
  }

  // Logado sem aceitar a versão vigente dos termos (conta antiga, criada pelo painel ou termos novos): antes de
  // qualquer tela do app, o aceite. Só GET, pelo mesmo motivo do redirect acima.
  if (
    user &&
    request.method === "GET" &&
    !PUBLIC_PATHS.includes(pathname) &&
    pathname !== ACEITE_PATH &&
    !aceitouTermosVigentes(user.user_metadata)
  ) {
    return redirecionar(ACEITE_PATH, true);
  }

  // Primeiro acesso: a pessoa escolhe os módulos que quer ver (vale só para ela). O onboarding fica de fora, porque
  // a família vem antes; depois de criá-la, a próxima página traz a pessoa para cá.
  if (
    user &&
    request.method === "GET" &&
    !PUBLIC_PATHS.includes(pathname) &&
    ![ACEITE_PATH, MODULOS_PATH, "/onboarding"].includes(pathname) &&
    modulosEscolhidos(user.user_metadata) === null &&
    (await escolhaNaoSalva(supabase))
  ) {
    return redirecionar(MODULOS_PATH, true);
  }

  return response;
}
