// Links de e-mail do Supabase Auth (recuperação de senha, confirmação de cadastro). Lógica pura, sem rede.
//
// Por que existe: quando o endereço pedido pelo app não está nos Redirect URLs do painel do Supabase, o link do e-mail
// volta para o Site URL (já foi "http://localhost:3000") na raiz ou em /login, com `?code=` ou `?token_hash=`. Sem tratar
// isso, a pessoa cairia na apresentação ou no login sem entender nada. O app encaminha esses parâmetros para /auth/confirm,
// que já sabe consumi-los. O painel continua sendo a correção de verdade (só o dono mexe nele).

// Só estes parâmetros seguem adiante: nada mais da URL de entrada chega ao /auth/confirm (o `next` é decidido lá).
const TIPOS_DE_LINK = ["recovery", "signup", "invite", "magiclink", "email", "email_change"];

// /?code=…, /login?token_hash=…&type=recovery: devolve o destino em /auth/confirm; qualquer outra URL, null.
export function destinoDoLinkDeAuth(pathname: string, busca: URLSearchParams): string | null {
  if (pathname !== "/" && pathname !== "/login") return null;
  const code = busca.get("code");
  const tokenHash = busca.get("token_hash");
  const type = busca.get("type");
  if (!code && !tokenHash) return null;
  const params = new URLSearchParams();
  if (code) params.set("code", code);
  if (tokenHash) {
    params.set("token_hash", tokenHash);
    if (type && TIPOS_DE_LINK.includes(type)) params.set("type", type);
  }
  return `/auth/confirm?${params.toString()}`;
}

// SITE_URL de produção: https, sem caminho, e nunca a máquina local. Valor ruim aqui geraria links de e-mail que não abrem
// para ninguém (o caso de localhost). Devolve o endereço sem barra final, ou null se não servir.
export function siteUrlDeProducao(valor: string | undefined): string | null {
  if (!valor) return null;
  let url: URL;
  try {
    url = new URL(valor.trim());
  } catch {
    return null;
  }
  const local = /^(localhost|127\.|0\.0\.0\.0|\[?::1\]?$)/i.test(url.hostname);
  if (url.protocol !== "https:" || local || url.pathname !== "/" || url.search || url.hash) return null;
  return url.origin;
}
