import { describe, expect, it } from "vitest";
import { avisoDeAmbiente, REF_BANCO_REAL } from "./guarda-de-ambiente";

const REAL = `https://${REF_BANCO_REAL}.supabase.co`;
const TESTE = "https://pcqloubofvswgyaeaxud.supabase.co";

describe("avisoDeAmbiente", () => {
  it("next dev com o banco real: bloqueia", () => {
    const a = avisoDeAmbiente({ NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: REAL });
    expect(a?.nivel).toBe("bloquear");
    expect(a?.mensagem).toContain("ALLOW_PROD_DB=1");
  });

  it("next dev com o banco de teste, ou sem URL: livre", () => {
    expect(avisoDeAmbiente({ NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: TESTE })).toBeNull();
    expect(avisoDeAmbiente({ NODE_ENV: "development" })).toBeNull();
  });

  it("ALLOW_PROD_DB=1 libera de propósito; qualquer outro valor não", () => {
    expect(avisoDeAmbiente({ NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: REAL, ALLOW_PROD_DB: "1" })).toBeNull();
    expect(avisoDeAmbiente({ NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: REAL, ALLOW_PROD_DB: "true" })?.nivel).toBe("bloquear");
  });

  it("produção na Vercel com o banco real: nada muda", () => {
    expect(avisoDeAmbiente({ NODE_ENV: "production", VERCEL: "1", NEXT_PUBLIC_SUPABASE_URL: REAL })).toBeNull();
  });

  it("produção fora da Vercel (next start local) com o banco real: só avisa", () => {
    expect(avisoDeAmbiente({ NODE_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: REAL })?.nivel).toBe("avisar");
    expect(avisoDeAmbiente({ NODE_ENV: "production", NEXT_PUBLIC_SUPABASE_URL: TESTE })).toBeNull();
  });

  it("testes automatizados (NODE_ENV=test) nunca são barrados", () => {
    expect(avisoDeAmbiente({ NODE_ENV: "test", NEXT_PUBLIC_SUPABASE_URL: REAL })).toBeNull();
  });
});
