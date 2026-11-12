import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  item: null as null | Record<string, unknown>,
  gravacoes: [] as { tabela: string; op: string }[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      let op = "select";
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              if (op !== "select") estado.gravacoes.push({ tabela, op });
              const data = op === "select" && tabela === "home_inventory" ? estado.item : op === "select" ? [] : null;
              return Promise.resolve({ data, error: null }).then(ok, ko);
            };
          }
          if (prop === "insert" || prop === "update" || prop === "delete") {
            return () => {
              op = prop;
              return proxy;
            };
          }
          return () => proxy;
        },
      });
      return proxy;
    },
  }),
}));

import { avancarStatusItemCasa } from "./actions";

const ITEM = "55555555-5555-4555-8555-555555555555";

beforeEach(() => {
  estado.ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }, { id: "m2" }] };
  estado.gravacoes = [];
  estado.item = { id: ITEM, room: "Cozinha", name: "Geladeira", kind: "item", status: "desejado", price: 3500, warranty_until: null };
});

describe("avancarStatusItemCasa", () => {
  it("comprado com preço abre o Lançar preenchido e não grava gasto sozinho", async () => {
    await expect(avancarStatusItemCasa(ITEM, "comprado")).rejects.toThrow(`REDIRECT /lancamentos/novo?item=${ITEM}`);
    expect(estado.gravacoes).toEqual([{ tabela: "home_inventory", op: "update" }]);
  });

  it("comprado sem preço só muda o status", async () => {
    estado.item = { ...estado.item, price: null };
    expect(await avancarStatusItemCasa(ITEM, "comprado")).toEqual({ error: null });
    expect(estado.gravacoes.some((g) => g.tabela === "lancamentos")).toBe(false);
  });
});
