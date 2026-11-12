import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  erroRenovar: null as null | { code: string },
  saiu: false,
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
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

import { salvarModulos } from "./actions";

const formulario = () => {
  const fd = new FormData();
  fd.append("modulo", "tarefas");
  return fd;
};

beforeEach(() => {
  estado.erroRenovar = null;
  estado.saiu = false;
});

describe("salvarModulos", () => {
  it("salva, renova e vai para o Início", async () => {
    await expect(salvarModulos({ error: null }, formulario())).rejects.toThrow("REDIRECT /dashboard");
    expect(estado.saiu).toBe(false);
  });

  // Sessão revogada pelo Supabase: o token antigo (sem a escolha) seguiria valendo e o proxy traria a pessoa de volta
  // para /modulos a cada página, sem saída. Sair e entrar de novo traz um token com a escolha já salva.
  it("renovação recusada: encerra a sessão e manda para o login", async () => {
    estado.erroRenovar = { code: "refresh_token_already_used" };
    await expect(salvarModulos({ error: null }, formulario())).rejects.toThrow("REDIRECT /login");
    expect(estado.saiu).toBe(true);
  });
});
