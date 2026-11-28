// Guarda contra rodar o app na máquina com a chave do banco REAL (decisão de 28/11/2026, placar 3x2): os logs de produção
// mostraram um `localhost:3000` gravando no projeto de produção, e um pedido de recuperação de senha saiu dele com link
// apontando para o computador. A pasta web/.env.local aponta para o projeto de TESTE; o real só entra de propósito.
//
// - `next dev` com o endereço do banco real: recusa (a menos que ALLOW_PROD_DB=1).
// - servidor de produção fora da Vercel (ex.: `next start` local) com o banco real: só avisa.
// Na Vercel nada muda. Não há segredo aqui: o identificador do projeto já está na documentação.

export const REF_BANCO_REAL = "rbgqwkzutixygbuwzcpa";

export type AvisoDeAmbiente = { nivel: "bloquear" | "avisar"; mensagem: string };

export function avisoDeAmbiente(env: Record<string, string | undefined>): AvisoDeAmbiente | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!url.includes(REF_BANCO_REAL) || env.ALLOW_PROD_DB === "1") return null;
  if (env.NODE_ENV === "development") {
    return {
      nivel: "bloquear",
      mensagem:
        `Este servidor de desenvolvimento está apontando para o banco REAL (${REF_BANCO_REAL}). ` +
        "Use o projeto de teste (web/.env.local) ou, de propósito, defina ALLOW_PROD_DB=1.",
    };
  }
  if (env.NODE_ENV === "production" && !env.VERCEL) {
    return {
      nivel: "avisar",
      mensagem: `Servidor de produção fora da Vercel usando o banco REAL (${REF_BANCO_REAL}). Confirme que é de propósito.`,
    };
  }
  return null;
}
