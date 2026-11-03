import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cookieRecuperacaoValido,
  criarCookieRecuperacao,
  RECOVERY_MAX_AGE,
  segredoRecuperacao,
} from "./recovery-cookie";

const USUARIO = "11111111-1111-4111-8111-111111111111";
const OUTRO = "22222222-2222-4222-8222-222222222222";
const AGORA = Date.UTC(2026, 9, 27, 12, 0, 0);

afterEach(() => vi.unstubAllEnvs());

describe("cookie de recuperação de senha", () => {
  it("vale para o usuário que o ganhou, dentro do prazo", () => {
    const cookie = criarCookieRecuperacao(USUARIO, AGORA);
    expect(cookieRecuperacaoValido(cookie, USUARIO, AGORA + 1000)).toBe(true);
    expect(cookieRecuperacaoValido(cookie, USUARIO, AGORA + (RECOVERY_MAX_AGE - 1) * 1000)).toBe(true);
  });

  it("expira", () => {
    const cookie = criarCookieRecuperacao(USUARIO, AGORA);
    expect(cookieRecuperacaoValido(cookie, USUARIO, AGORA + (RECOVERY_MAX_AGE + 5) * 1000)).toBe(false);
  });

  it("não vale para outro usuário (preso a quem entrou pelo link)", () => {
    expect(cookieRecuperacaoValido(criarCookieRecuperacao(USUARIO, AGORA), OUTRO, AGORA)).toBe(false);
  });

  it('o literal "1" de antes e outras falsificações não valem', () => {
    for (const falso of ["1", "", "123.abc", "99999999999.deadbeef", `${Math.floor(AGORA / 1000) + 600}.${"0".repeat(64)}`, "a.b.c"]) {
      expect(cookieRecuperacaoValido(falso, USUARIO, AGORA), falso).toBe(false);
    }
    expect(cookieRecuperacaoValido(undefined, USUARIO, AGORA)).toBe(false);
    expect(cookieRecuperacaoValido(criarCookieRecuperacao(USUARIO, AGORA), undefined, AGORA)).toBe(false);
  });

  it("estender o prazo à mão invalida a assinatura", () => {
    const [expira, assinatura] = criarCookieRecuperacao(USUARIO, AGORA).split(".");
    const adulterado = `${Number(expira) + 86400}.${assinatura}`;
    expect(cookieRecuperacaoValido(adulterado, USUARIO, AGORA)).toBe(false);
  });

  it("assinatura de tamanho diferente não derruba a comparação", () => {
    const [expira] = criarCookieRecuperacao(USUARIO, AGORA).split(".");
    expect(cookieRecuperacaoValido(`${expira}.abcd`, USUARIO, AGORA)).toBe(false);
  });

  it("em produção exige o segredo (mínimo 32 caracteres) e não cai num valor padrão", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "");
    expect(() => criarCookieRecuperacao(USUARIO, AGORA)).toThrow(/RECOVERY_COOKIE_SECRET/);
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "curto");
    expect(() => criarCookieRecuperacao(USUARIO, AGORA)).toThrow(/RECOVERY_COOKIE_SECRET/);
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "x".repeat(40));
    const cookie = criarCookieRecuperacao(USUARIO, AGORA);
    expect(cookieRecuperacaoValido(cookie, USUARIO, AGORA)).toBe(true);
  });

  it("a checagem do segredo pode rodar sozinha (antes de gastar o link de uso único)", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "");
    expect(() => segredoRecuperacao()).toThrow(/RECOVERY_COOKIE_SECRET/);
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "x".repeat(32));
    expect(segredoRecuperacao()).toBe("x".repeat(32));
  });

  it("segredos diferentes não validam o cookie um do outro", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "a".repeat(40));
    const cookie = criarCookieRecuperacao(USUARIO, AGORA);
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "b".repeat(40));
    expect(cookieRecuperacaoValido(cookie, USUARIO, AGORA)).toBe(false);
  });
});
