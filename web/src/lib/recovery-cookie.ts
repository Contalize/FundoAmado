import { createHmac, timingSafeEqual } from "node:crypto";

// Cookie que autoriza /redefinir-senha por pouco tempo logo após um link de recuperação válido (gravado em
// src/app/auth/confirm/route.ts, conferido na página e na action). Sem ele, qualquer sessão logada trocaria a
// senha por essa tela sem digitar a atual, e não só quem veio do link.
//
// LIMITE: ele guarda a TELA e a action `redefinirSenha`, não o Supabase. Quem já tem o token de sessão (XSS,
// aparelho desbloqueado) pode chamar `auth.updateUser` direto, por isso valem também a CSP e a opção "Secure
// password change" do painel (docs/SEGURANCA.md).
//
// O valor é "<expira>.<HMAC-SHA256 de usuário+expira>", com um segredo SÓ do servidor: o cookie fica preso a UM
// usuário e a UM prazo, e não dá para forjá-lo no console do navegador (antes era o literal "1").
export const COOKIE_RECOVERY = "pw_recovery";
export const RECOVERY_MAX_AGE = 600; // 10 min: tempo de sobra pra digitar a senha nova
// O cookie só vale (e só é enviado) nesta página: o caminho do `delete` tem que ser o mesmo da gravação, senão o
// navegador o trata como OUTRO cookie e o original sobrevive.
export const RECOVERY_PATH = "/redefinir-senha";

// RECOVERY_COOKIE_SECRET (mínimo 32 caracteres) é obrigatória em produção. Em desenvolvimento vale um valor fixo:
// o Next pode carregar a rota e a página em instâncias separadas do módulo, e um segredo aleatório por instância
// faria o cookie gravado numa não valer na outra.
export function segredoRecuperacao(): string {
  const s = process.env.RECOVERY_COOKIE_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("RECOVERY_COOKIE_SECRET ausente ou com menos de 32 caracteres.");
  }
  return "segredo-so-de-desenvolvimento-nao-use-em-producao";
}

const assinar = (usuario: string, expira: number) =>
  createHmac("sha256", segredoRecuperacao()).update(`${usuario}.${expira}`).digest("hex");

export function criarCookieRecuperacao(usuario: string, agora = Date.now()): string {
  const expira = Math.floor(agora / 1000) + RECOVERY_MAX_AGE;
  return `${expira}.${assinar(usuario, expira)}`;
}

export function cookieRecuperacaoValido(valor: string | undefined, usuario: string | undefined, agora = Date.now()): boolean {
  if (!valor || !usuario) return false;
  const [expiraTxt, assinatura] = valor.split(".");
  if (!expiraTxt || !/^\d+$/.test(expiraTxt) || !assinatura || !/^[0-9a-f]+$/.test(assinatura)) return false;
  const expira = Number(expiraTxt);
  if (expira < Math.floor(agora / 1000)) return false;
  const esperado = Buffer.from(assinar(usuario, expira), "hex");
  const recebido = Buffer.from(assinatura, "hex");
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}
