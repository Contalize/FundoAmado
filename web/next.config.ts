import path from "node:path";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
// O navegador fala direto com o Supabase (login, consultas do cliente, envio de comprovantes): só esse host
// é liberado além do próprio app.
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";

// CSP (fase 1, sem nonce): barra iframe, <object>, <base>, formulário para fora e conexão a qualquer host que
// não seja o app e o Supabase. `script-src 'unsafe-inline'` é o ponto fraco: o Next injeta scripts inline na
// hidratação; a fase 2 (nonce no src/proxy.ts) o troca. 'wasm-unsafe-eval' é só para compilar o WebAssembly do leitor de
// código de barras (iOS), sem liberar eval de JavaScript. `style-src 'unsafe-inline'` fica porque o app usa
// style={{...}} em muitas telas e um nonce não cobre atributo style.
// Só em produção: em desenvolvimento o React usa eval e o hot reload quebraria.
// CSP_MODO=report grava a política como "só relatório" (não bloqueia nada): válvula de escape se uma tela
// legítima for barrada, sem precisar mexer no código.
const soRelatorio = process.env.CSP_MODO === "report";
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data: ${supabase}`.trim(),
  "font-src 'self' data:",
  `connect-src 'self' ${supabase}`.trim(),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  // Em modo "só relatório" o navegador ignora esta diretiva e acusa erro no console de toda página.
  ...(soRelatorio ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), browsing-topics=()" },
  { key: "X-Frame-Options", value: "DENY" },
  ...(isDev
    ? []
    : [
        // Sem includeSubDomains nem preload de propósito: valem para o domínio inteiro e são difíceis de desfazer.
        { key: "Strict-Transport-Security", value: "max-age=63072000" },
        {
          key: soRelatorio ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy",
          value: csp,
        },
      ]),
];

const nextConfig: NextConfig = {
  experimental: {
    agentUpgrade: "security",
  },
  // Evita que o Next confunda esta pasta com o package-lock.json da raiz do
  // repositório (que guarda os arquivos .gs/.html do app antigo, fora deste
  // git repo).
  turbopack: {
    root: path.join(__dirname),
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
