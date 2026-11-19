import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => ({ householdId: "h1", userId: "u1", memberId: "m1" }) }));
vi.mock("@/lib/consulta", () => ({ listasDaFamilia: async () => ["l1"] }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: () => {
      const cadeia: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "order", "limit", "returns", "maybeSingle"]) cadeia[m] = () => cadeia;
      cadeia.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok);
      return cadeia;
    },
  }),
}));

import { buscarProduto } from "./produto-actions";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("buscarProduto: Open Food Facts", () => {
  it("código que a família não conhece consulta a base aberta com um dia de cache no servidor (SEG-08)", async () => {
    const chamado = vi.fn(async () => new Response(JSON.stringify({ status: 0 }), { status: 404 }));
    vi.stubGlobal("fetch", chamado);
    await buscarProduto("7891000100103");
    expect(chamado).toHaveBeenCalledTimes(1);
    const [url, opcoes] = chamado.mock.calls[0] as unknown as [string, RequestInit & { next?: { revalidate?: number } }];
    expect(url).toContain("/product/7891000100103.json");
    expect(opcoes.next).toEqual({ revalidate: 86400 });
  });
});
