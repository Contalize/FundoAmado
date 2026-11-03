import { beforeEach, describe, expect, it, vi } from "vitest";

type Resposta = { data: unknown; error: { message: string } | null };

const estado = vi.hoisted(() => ({
  claims: null as null | { claims: { sub: string } },
  vinculo: { data: null, error: null } as Resposta,
  membros: { data: [], error: null } as Resposta,
}));

vi.mock("next/navigation", () => ({ redirect: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getClaims: async () => ({ data: estado.claims }) },
    from: () => {
      // A 1ª consulta é o vínculo (termina em maybeSingle); a 2ª, a lista de membros (termina em returns).
      const cadeia = {
        select: () => cadeia,
        eq: () => cadeia,
        order: () => cadeia,
        limit: () => cadeia,
        maybeSingle: async () => estado.vinculo,
        returns: async () => estado.membros,
      };
      return cadeia;
    },
  }),
}));

import { getHouseholdContext } from "./household";

const vinculo = {
  id: "m1",
  household_id: "h1",
  households: { name: "Casa", max_members: 3 },
};

beforeEach(() => {
  estado.claims = { claims: { sub: "u1" } };
  estado.vinculo = { data: vinculo, error: null };
  estado.membros = { data: [{ id: "m1" }], error: null };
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

  it("monta o contexto com a família e os membros", async () => {
    expect(await getHouseholdContext()).toMatchObject({
      userId: "u1",
      memberId: "m1",
      householdId: "h1",
      householdName: "Casa",
      maxMembers: 3,
      members: [{ id: "m1" }],
    });
  });

  it("erro do banco ao ler o vínculo: lança, não finge que o usuário não tem família", async () => {
    estado.vinculo = { data: null, error: { message: "timeout" } };
    await expect(getHouseholdContext()).rejects.toThrow("Não foi possível ler a família.");
  });

  it("erro do banco ao ler os membros: lança, não devolve a lista vazia", async () => {
    estado.membros = { data: null, error: { message: "timeout" } };
    await expect(getHouseholdContext()).rejects.toThrow("Não foi possível ler os membros da família.");
  });
});
