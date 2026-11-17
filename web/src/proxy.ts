import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // manifest.webmanifest: o navegador o busca sem cookie de sessão; se fosse redirecionado para
    // o login, o app não instalaria. É público e sem dado nenhum (nome, ícones, cores).
    // Imagem de public/ passa sem sessão (a tela de login mostra o logo): só arquivo de UM segmento, na raiz ou
    // em /marca/. Terminar em ".png" não basta: "/projetos/x.png" é a rota dinâmica [id] e tem de passar pelo proxy.
    "/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest$|auth/|zxing/|(?:marca/)?[^/]+\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
