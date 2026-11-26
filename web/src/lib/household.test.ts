import { beforeEach, describe, expect, it, vi } from "vitest";

type Resposta = { data: unknown; error: { message: string } | null };

const estado = vi.hoisted(() => ({
  claims: null as null | { claims: { sub: string } },
  vinculo: { data: null, error: null } as Resposta,
  consultas: 0,
}));

vi.mock("next/navigation", () => ({ redirect: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: estado.claims }) },
    from: () => {
      // Uma consulta só: o vínculo com a família e os membros no embed (termina em maybeSingle).
      estado.consultas += 1;
      const cadeia = {
        select: () => cadeia,
        eq: () => cadeia,
        order: () => cadeia,
        limit: () => cadeia,
        maybeSingle: async () => estado.vinculo,
      };
      return cadeia;
    },
  }),
}));

import { getHouseholdContext } from "./household";

const vinculo = {
  id: "m1",
  household_id: "h1",
  households: {
    name: "Casa",
    max_members: 3,
    household_members: [
      { id: "m2", joined_at: "2026-11-02T10:00:00Z", parte_pct: 40 },
      { id: "m1", joined_at: "2026-11-01T10:00:00Z", parte_pct: 60 },
    ],
  },
};

beforeEach(() => {
  estado.claims = { claims: { sub: "u1" } };
  estado.vinculo = { data: vinculo, error: null };
  estado.consultas = 0;
});

describe("getHouseholdContext", () => {
  it("sem sessão: null", async () => {
    estado.claims = null;
    expect(await getHouseholdContext()).toBeNull();
  });

  it("logado sem família: null (é o caso do onboarding)", async () => {
    estado.vinculo = { data: null, error: null };
    expect(await getHouseholdContext()).toBeNull();
  });

  it("monta o contexto com a família e os membros (na ordem de entrada, com a parte) numa consulta só (PERF-04)", async () => {
    expect(await getHouseholdContext()).toMatchObject({
      userId: "u1",
      memberId: "m1",
      householdId: "h1",
      householdName: "Casa",
      maxMembers: 3,
      members: [
        { id: "m1", parte_pct: 60 },
        { id: "m2", parte_pct: 40 },
      ],
    });
    expect(estado.consultas).toBe(1);
  });

  it("erro do banco ao ler o vínculo: lança, não finge que o usuário não tem família", async () => {
    estado.vinculo = { data: null, error: { message: "timeout" } };
    await expect(getHouseholdContext()).rejects.toThrow("Não foi possível ler a família.");
  });

  // Se o embed da família vier vazio (RLS ou PostgREST falhando), seguir com "Minha família", limite 2 e nenhum
  // membro gravaria gasto de casal com split_pct 100. Melhor a tela de erro com "tentar de novo".
  it.each([
    ["a família não veio (households null)", null],
    ["a família veio sem lista de membros", { name: "Casa", max_members: 3, household_members: null }],
    ["a família veio com a lista de membros vazia", { name: "Casa", max_members: 3, household_members: [] }],
  ])("%s: lança, não degrada para uma família sem membros", async (_, households) => {
    estado.vinculo = { data: { id: "m1", household_id: "h1", households }, error: null };
    await expect(getHouseholdContext()).rejects.toThrow("Não foi possível ler a família.");
  });
});
