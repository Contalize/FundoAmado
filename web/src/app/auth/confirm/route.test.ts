import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { COOKIE_RECOVERY, cookieRecuperacaoValido } from "@/lib/recovery-cookie";

const USUARIO = "11111111-1111-4111-8111-111111111111";
const auth = vi.hoisted(() => ({
  verifyOtp: vi.fn(),
  exchangeCodeForSession: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

import { GET } from "./route";

const abrir = (busca: string) => GET(new NextRequest(`https://app.test/auth/confirm?${busca}`));
const destino = (r: Response) => r.headers.get("location");

beforeEach(() => {
  auth.verifyOtp.mockReset().mockResolvedValue({ data: { user: { id: USUARIO } }, error: null });
  auth.exchangeCodeForSession.mockReset();
});

describe("/auth/confirm", () => {
  it("link de senha com token_hash: leva o token ao formulário SEM gastá-lo (leitor de e-mail abre o link antes)", async () => {
    const r = await abrir("token_hash=abc%2B1&type=recovery&next=/redefinir-senha");
    expect(destino(r)).toBe("https://app.test/redefinir-senha?token_hash=abc%2B1");
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  it("confirmação de cadastro com token_hash: confere e segue para o `next`", async () => {
    const r = await abrir("token_hash=abc&type=email&next=/onboarding");
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: "email", token_hash: "abc" });
    expect(destino(r)).toBe("https://app.test/onboarding");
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

  it("`next` só aceita caminho interno", async () => {
    expect(destino(await abrir("token_hash=abc&type=email&next=@evil.com"))).toBe("https://app.test/dashboard");
  });
});
