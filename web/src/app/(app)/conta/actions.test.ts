import { beforeEach, describe, expect, it, vi } from "vitest";
import { criarSupabaseFalso } from "@/test/supabase-falso";

const banco = criarSupabaseFalso();

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => null }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => banco.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { trocarSenha } from "./actions";

const EMAIL = "pessoa@exemplo.com";
const formulario = (campos: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.set(k, v);
  return fd;
};
const troca = { senhaAtual: "senha-antiga-1", novaSenha: "senha-nova-123", confirmarSenha: "senha-nova-123" };
const inicial = { error: null };

beforeEach(() => {
  banco.limpar();
  banco.auth.getClaims.mockResolvedValue({ data: { claims: { sub: "u1", email: EMAIL } }, error: null });
});

describe("trocarSenha", () => {
  it("sem sessão (ou sessão sem e-mail) não tenta nada", async () => {
    banco.auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect((await trocarSenha(inicial, formulario(troca))).error).toBeTruthy();
    banco.auth.getClaims.mockResolvedValue({ data: { claims: { sub: "u1" } }, error: null });
    expect((await trocarSenha(inicial, formulario(troca))).error).toBeTruthy();
    expect(banco.auth.signInWithPassword).not.toHaveBeenCalled();
    expect(banco.auth.updateUser).not.toHaveBeenCalled();
  });

  it("senha nova curta ou diferente da confirmação é recusada antes de conferir a atual", async () => {
    expect((await trocarSenha(inicial, formulario({ ...troca, novaSenha: "curta", confirmarSenha: "curta" }))).error).toMatch(
      /pelo menos 8/,
    );
    expect((await trocarSenha(inicial, formulario({ ...troca, confirmarSenha: "outra-senha-1" }))).error).toMatch(
      /não coincidem/,
    );
    expect(banco.auth.signInWithPassword).not.toHaveBeenCalled();
    expect(banco.auth.updateUser).not.toHaveBeenCalled();
  });

  it("senha atual errada não troca a senha nem derruba os outros aparelhos", async () => {
    banco.auth.signInWithPassword.mockResolvedValue({ data: null, error: { code: "invalid_credentials", message: "Invalid login credentials" } });
    const r = await trocarSenha(inicial, formulario(troca));
    expect(r.error).toMatch(/atual/i);
    expect(r.ok).toBeUndefined();
    expect(banco.auth.signInWithPassword).toHaveBeenCalledWith({ email: EMAIL, password: "senha-antiga-1" });
    expect(banco.auth.updateUser).not.toHaveBeenCalled();
    expect(banco.auth.signOut).not.toHaveBeenCalled();
  });

  it("com a senha atual certa, troca e encerra a sessão dos outros aparelhos", async () => {
    expect(await trocarSenha(inicial, formulario(troca))).toEqual({ error: null, ok: true });
    expect(banco.auth.updateUser).toHaveBeenCalledWith({ password: "senha-nova-123" });
    expect(banco.auth.signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("falha ao gravar a senha nova não encerra as outras sessões", async () => {
    banco.auth.updateUser.mockResolvedValue({ data: null, error: { code: "same_password", message: "detalhe" } });
    const r = await trocarSenha(inicial, formulario(troca));
    expect(r.error).toBeTruthy();
    expect(r.ok).toBeUndefined();
    expect(banco.auth.signOut).not.toHaveBeenCalled();
  });
});
