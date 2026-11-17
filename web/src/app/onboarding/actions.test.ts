import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ error: null })) }));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: estado.rpc,
    auth: { getClaims: async () => ({ data: { claims: { sub: "user-1" } } }) },
  }),
}));
vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => null }));
vi.mock("@/lib/termos", () => ({ registrarAceite: async () => null }));
vi.mock("@/lib/perfil", () => ({ salvarNomeExibicao: async () => null }));

import { criarFamilia } from "./actions";

const formulario = (campos: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  return fd;
};

beforeEach(() => estado.rpc.mockClear());

describe("criarFamilia", () => {
  it("'Só eu': o espaço leva o nome da pessoa e não pede nome de família", async () => {
    await expect(criarFamilia({ error: null }, formulario({ displayName: "Afonso", solo: "1" }))).rejects.toThrow(
      "REDIRECT /dashboard",
    );
    expect(estado.rpc).toHaveBeenCalledWith("create_household", { household_name: "Afonso" });
  });

  it("'Eu e outra pessoa': usa o nome do espaço informado", async () => {
    await expect(
      criarFamilia({ error: null }, formulario({ displayName: "Afonso", familyName: "Afonso & Mariana" })),
    ).rejects.toThrow("REDIRECT /dashboard");
    expect(estado.rpc).toHaveBeenCalledWith("create_household", { household_name: "Afonso & Mariana" });
  });

  it("sem 'Só eu' e sem nome do espaço, recusa e não cria nada", async () => {
    const r = await criarFamilia({ error: null }, formulario({ displayName: "Afonso" }));
    expect(r.error).toBe("Dê um nome ao espaço de vocês.");
    expect(estado.rpc).not.toHaveBeenCalled();
  });
});
