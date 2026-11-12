import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  erroRenovar: null as null | { code: string },
  saiu: false,
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async () => ({ error: null }),
    auth: {
      updateUser: async () => ({ error: null }),
      refreshSession: async () => ({ error: estado.erroRenovar }),
      signOut: async () => {
        estado.saiu = true;
        return { error: null };
      },
    },
  }),
}));

import { aceitarTermos } from "./actions";

const formulario = () => {
  const fd = new FormData();
  fd.append("aceiteTermos", "on");
  fd.append("maioridade", "on");
  return fd;
};

beforeEach(() => {
  estado.erroRenovar = null;
  estado.saiu = false;
});

describe("aceitarTermos", () => {
  it("registra, renova e vai para o Início", async () => {
    await expect(aceitarTermos({ error: null }, formulario())).rejects.toThrow("REDIRECT /dashboard");
    expect(estado.saiu).toBe(false);
  });

  // Mesmo caso de salvarModulos: com a sessão revogada, o token antigo (sem o aceite) prenderia a pessoa nesta tela.
  it("renovação recusada: encerra a sessão e manda para o login", async () => {
    estado.erroRenovar = { code: "refresh_token_already_used" };
    await expect(aceitarTermos({ error: null }, formulario())).rejects.toThrow("REDIRECT /login");
    expect(estado.saiu).toBe(true);
  });
});
