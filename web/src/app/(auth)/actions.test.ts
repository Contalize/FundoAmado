import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_RECOVERY, cookieRecuperacaoValido, criarCookieRecuperacao } from "@/lib/recovery-cookie";

const USUARIO = "11111111-1111-4111-8111-111111111111";
const estado = vi.hoisted(() => ({
  sub: null as null | string,
  cookies: new Map<string, string>(),
  redirecionou: null as null | string,
}));
const auth = vi.hoisted(() => ({
  getClaims: vi.fn(),
  verifyOtp: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  signUp: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => {
    estado.redirecionou = destino;
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "app.test" }),
  cookies: async () => ({
    get: (nome: string) => (estado.cookies.has(nome) ? { value: estado.cookies.get(nome) } : undefined),
    set: (nome: string, valor: string) => estado.cookies.set(nome, valor),
    delete: ({ name }: { name: string }) => estado.cookies.delete(name),
  }),
}));

import { cadastrar, pedirRecuperacao, redefinirSenha } from "./actions";

const formulario = (campos: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.set(k, v);
  return fd;
};
const SENHA = { password: "senha-nova-123", confirmPassword: "senha-nova-123" };
const inicial = { error: null };

beforeEach(() => {
  estado.sub = null;
  estado.cookies.clear();
  estado.redirecionou = null;
  auth.getClaims.mockReset().mockImplementation(async () => ({ data: estado.sub ? { claims: { sub: estado.sub } } : null }));
  auth.verifyOtp.mockReset().mockResolvedValue({ data: { user: { id: USUARIO } }, error: null });
  auth.updateUser.mockReset().mockResolvedValue({ error: null });
  auth.signOut.mockReset().mockResolvedValue({ error: null });
  auth.resetPasswordForEmail.mockReset().mockResolvedValue({ error: null });
  auth.signUp.mockReset().mockResolvedValue({ data: { session: null }, error: null });
});

describe("redefinirSenha", () => {
  it("senha inválida não gasta o link", async () => {
    const r = await redefinirSenha(inicial, formulario({ password: "curta", confirmPassword: "curta", token_hash: "abc" }));
    expect(r.error).toMatch(/pelo menos 8/);
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("link com token_hash: confere como recuperação, troca a senha e encerra as outras sessões", async () => {
    await redefinirSenha(inicial, formulario({ ...SENHA, token_hash: "abc" }));
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: "abc" });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: SENHA.password });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "others" });
    expect(estado.cookies.has(COOKIE_RECOVERY)).toBe(false);
    expect(estado.redirecionou).toBe("/dashboard");
  });

  it("token recusado: mensagem de link inválido, sem trocar a senha", async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: { code: "otp_expired" } });
    const r = await redefinirSenha(inicial, formulario({ ...SENHA, token_hash: "velho" }));
    expect(r.error).toMatch(/não é mais válido/);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("senha recusada depois do link gasto: fica o cookie, e a 2ª tentativa não precisa do link", async () => {
    auth.updateUser.mockResolvedValueOnce({ error: { code: "same_password" } });
    const r = await redefinirSenha(inicial, formulario({ ...SENHA, token_hash: "abc" }));
    expect(r.error).toMatch(/diferente da atual/);
    expect(cookieRecuperacaoValido(estado.cookies.get(COOKIE_RECOVERY), USUARIO)).toBe(true);

    estado.sub = USUARIO; // o verifyOtp deixou a pessoa com sessão
    await redefinirSenha(inicial, formulario({ ...SENHA, token_hash: "abc" }));
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
    expect(estado.redirecionou).toBe("/dashboard");
  });

  it("sem link e sem cookie: sessão logada não troca a senha por esta tela", async () => {
    estado.sub = USUARIO;
    const r = await redefinirSenha(inicial, formulario(SENHA));
    expect(r.error).toMatch(/não é mais válido/);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("cookie de outro usuário não vale", async () => {
    estado.sub = USUARIO;
    estado.cookies.set(COOKIE_RECOVERY, criarCookieRecuperacao("22222222-2222-4222-8222-222222222222"));
    const r = await redefinirSenha(inicial, formulario(SENHA));
    expect(r.error).toMatch(/não é mais válido/);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
});

describe("pedirRecuperacao", () => {
  it("o link do e-mail volta por /auth/confirm", async () => {
    await pedirRecuperacao(inicial, formulario({ email: "a@b.c" }));
    expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("a@b.c", {
      redirectTo: "https://app.test/auth/confirm?next=/redefinir-senha",
    });
  });

  describe("em produção (o link do e-mail nunca pode apontar para o computador de quem configurou)", () => {
    afterEach(() => vi.unstubAllEnvs());

    it("SITE_URL https do site: o link volta por ele", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("SITE_URL", "https://fundoamado.vercel.app/");
      await pedirRecuperacao(inicial, formulario({ email: "a@b.c" }));
      expect(auth.resetPasswordForEmail).toHaveBeenCalledWith("a@b.c", {
        redirectTo: "https://fundoamado.vercel.app/auth/confirm?next=/redefinir-senha",
      });
    });

    it("SITE_URL localhost, http ou ausente: não envia e-mail, devolve mensagem genérica", async () => {
      vi.stubEnv("NODE_ENV", "production");
      const erro = vi.spyOn(console, "error").mockImplementation(() => {});
      for (const ruim of ["http://localhost:3000", "https://localhost:3000", "http://fundoamado.vercel.app", ""]) {
        vi.stubEnv("SITE_URL", ruim);
        const r = await pedirRecuperacao(inicial, formulario({ email: "a@b.c" }));
        expect(r.error).toMatch(/Não foi possível enviar/);
      }
      expect(auth.resetPasswordForEmail).not.toHaveBeenCalled();
      expect(erro).toHaveBeenCalled();
      erro.mockRestore();
    });
  });

  it("pedido repetido (limite de envio) responde como enviado: não revela se o e-mail tem conta", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: { code: "over_email_send_rate_limit" } });
    expect(await pedirRecuperacao(inicial, formulario({ email: "a@b.c" }))).toEqual({ error: null, sent: true });
  });
});

describe("cadastrar: o link de confirmação também não pode apontar para fora do site", () => {
  const form = formulario({
    displayName: "Ana",
    email: "a@b.c",
    password: "senha-nova-123",
    confirmPassword: "senha-nova-123",
    aceiteTermos: "on",
    maioridade: "on",
  });
  afterEach(() => vi.unstubAllEnvs());

  it("SITE_URL https do site: o e-mail volta por /auth/confirm", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SITE_URL", "https://fundoamado.vercel.app");
    const r = await cadastrar(inicial, form);
    expect(r).toEqual({ error: null, sent: true });
    expect(auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({ options: expect.objectContaining({ emailRedirectTo: "https://fundoamado.vercel.app/auth/confirm?next=/onboarding" }) }),
    );
  });

  it("SITE_URL localhost em produção: não cria a conta e devolve mensagem, sem página de erro", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SITE_URL", "http://localhost:3000");
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await cadastrar(inicial, form);
    expect(r.error).toMatch(/Não foi possível criar a conta/);
    expect(auth.signUp).not.toHaveBeenCalled();
    erro.mockRestore();
  });
});
