import { avisoDeAmbiente } from "@/lib/guarda-de-ambiente";

// Roda uma vez quando o servidor sobe (guia: node_modules/next/dist/docs/01-app/02-guides/instrumentation.md).
// Recusa subir `next dev` contra o banco REAL e avisa quando um servidor fora da Vercel o usa (ver guarda-de-ambiente.ts).
export function register() {
  const aviso = avisoDeAmbiente(process.env);
  if (!aviso) return;
  if (aviso.nivel === "bloquear") throw new Error(aviso.mensagem);
  console.warn(`[FundoAmado] ${aviso.mensagem}`);
}
