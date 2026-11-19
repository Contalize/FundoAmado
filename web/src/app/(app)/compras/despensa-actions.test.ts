import { beforeEach, describe, expect, it, vi } from "vitest";
import { criarSupabaseFalso } from "@/test/supabase-falso";

const estado = vi.hoisted(() => ({ ctx: null as null | Record<string, unknown> }));
const banco = criarSupabaseFalso();

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => banco.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
// A lista de compras não entra nestes testes.
vi.mock("./actions", () => ({ adicionarItemNatural: vi.fn() }));

import { ajustarEstoqueDespensa } from "./despensa-actions";

const ITEM = "11111111-1111-4111-8111-111111111111";
const quantidades = () => banco.chamadasDe("pantry_items", "update").map((c) => (c.payload as { quantity: number }).quantity);

beforeEach(() => {
  estado.ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
  banco.limpar();
});

describe("ajustarEstoqueDespensa", () => {
  it("estoque nunca fica negativo", async () => {
    for (const q of [-1, -0.01, -1e9]) expect(await ajustarEstoqueDespensa(ITEM, q)).toEqual({ error: null });
    expect(quantidades()).toEqual([0, 0, 0]);
  });

  it("grava a quantidade em centésimos, filtrando por item e família", async () => {
    await ajustarEstoqueDespensa(ITEM, 2.345);
    await ajustarEstoqueDespensa(ITEM, 0);
    expect(quantidades()).toEqual([2.35, 0]);
    expect(banco.chamadas[0].filtros).toEqual([
      ["eq", "id", ITEM],
      ["eq", "household_id", "h1"],
    ]);
  });

  it("quantidade que não é número finito ou id inválido não vai ao banco", async () => {
    for (const q of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect((await ajustarEstoqueDespensa(ITEM, q)).error, String(q)).toBeTruthy();
    }
    expect((await ajustarEstoqueDespensa("abc", 1)).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });

  it("sem sessão não grava", async () => {
    estado.ctx = null;
    expect((await ajustarEstoqueDespensa(ITEM, 1)).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });
});
