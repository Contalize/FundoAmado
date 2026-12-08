import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { COOKIE_RECOVERY, cookieRecuperacaoValido } from "@/lib/recovery-cookie";

const USUARIO = "11111111-1111-4111-8111-111111111111";
const auth = vi.hoisted(() => ({
  verifyOtp: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  signOut: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

import { GET } from "./route";

const abrir = (busca: string) => GET(new NextRequest(`https://app.test/auth/confirm?${busca}`));
const destino = (r: Response) => r.headers.get("location");

beforeEach(() => {
  auth.verifyOtp.mockReset().mockResolvedValue({ data: { user: { id: USUARIO } }, error: null });
  auth.exchangeCodeForSession.mockReset();
  auth.signOut.mockReset().mockResolvedValue({ error: null });
});

describe("/auth/confirm", () => {
  it("link de senha com token_hash: leva o token ao formulário SEM gastá-lo (leitor de e-mail abre o link antes)", async () => {
    const r = await abrir("token_hash=abc%2B1&type=recovery&next=/redefinir-senha");
    expect(destino(r)).toBe("https://app.test/redefinir-senha?token_hash=abc%2B1");
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("confirmação de cadastro com token_hash: confirma, NÃO deixa sessão aberta e manda entrar com a senha", async () => {
    // Login CSRF: o link (token_hash) não está preso ao navegador. Quem o recebesse de outra pessoa entraria na conta
    // dela e lançaria as próprias finanças lá. Só a senha prova de quem é a conta.
    const r = await abrir("token_hash=abc&type=email&next=/onboarding");
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: "email", token_hash: "abc" });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(destino(r)).toBe("https://app.test/login?confirmado=1");
  });

  it("link de senha do template padrão (code): troca o código e dá o cookie de recuperação", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: USUARIO }, session: {}, redirectType: "recovery" },
      error: null,
    });
    const r = await abrir("code=xyz&next=/redefinir-senha");
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("xyz");
    expect(destino(r)).toBe("https://app.test/redefinir-senha");
    expect(cookieRecuperacaoValido(r.cookies.get(COOKIE_RECOVERY)?.value, USUARIO)).toBe(true);
  });

  it("code de confirmação de cadastro com next=/redefinir-senha NÃO ganha o cookie", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: USUARIO }, session: {}, redirectType: null },
      error: null,
    });
    const r = await abrir("code=xyz&next=/redefinir-senha");
    expect(destino(r)).toBe("https://app.test/dashboard");
    expect(r.cookies.get(COOKIE_RECOVERY)).toBeUndefined();
  });

  it("code de confirmação de cadastro: entra e segue para o `next`", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: USUARIO }, session: {}, redirectType: null },
      error: null,
    });
    expect(destino(await abrir("code=xyz&next=/onboarding"))).toBe("https://app.test/onboarding");
  });

  it("link de senha que falha cai onde se pede outro; os demais, no login", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ data: { user: null, session: null }, error: { code: "x" } });
    expect(destino(await abrir("code=xyz&next=/redefinir-senha"))).toBe(
      "https://app.test/esqueci-senha?erro=link-invalido",
    );
    // O Supabase recusou o link (vencido ou já usado) e devolveu só o erro.
    expect(destino(await abrir("next=/redefinir-senha&error_code=otp_expired"))).toBe(
      "https://app.test/esqueci-senha?erro=link-invalido",
    );
    auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: { code: "otp_expired" } });
    expect(destino(await abrir("token_hash=abc&type=email&next=/onboarding"))).toBe(
      "https://app.test/login?erro=link-invalido",
    );
  });

  it("`next` nunca leva para fora do site", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: USUARIO }, session: {}, redirectType: null },
      error: null,
    });
    for (const next of ["@evil.com", "https://evil.com", "//evil.com", "/\\evil.com", "%2F%2Fevil.com"]) {
      const r = await abrir(`code=xyz&next=${encodeURIComponent(next)}`);
      expect(new URL(destino(r)!).host, next).toBe("app.test");
    }
    // token_hash não usa o `next`: vai sempre para o login.
    const r = await abrir(`token_hash=abc&type=email&next=${encodeURIComponent("//evil.com")}`);
    expect(destino(r)).toBe("https://app.test/login?confirmado=1");
  });
});
