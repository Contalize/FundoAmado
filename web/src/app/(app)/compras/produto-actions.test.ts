import { afterEach, describe, expect, it, vi } from "vitest";

// `semTamanho`: simula o banco antes da 0033 (consulta que pede pack_size falha inteira com 42703).
const banco = vi.hoisted(() => ({
  semTamanho: false,
  consultas: [] as { tabela: string; colunas: string }[],
  catalogo: null as unknown,
  itens: [] as unknown[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => ({ householdId: "h1", userId: "u1", memberId: "m1" }) }));
vi.mock("@/lib/consulta", () => ({ listasDaFamilia: async () => ["l1"] }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      const cadeia: Record<string, unknown> = {};
      let colunas = "";
      for (const m of ["eq", "in", "order", "limit", "returns", "maybeSingle"]) cadeia[m] = () => cadeia;
      cadeia.select = (c: string) => {
        colunas = c;
        return cadeia;
      };
      cadeia.then = (ok: (v: unknown) => unknown) => {
        banco.consultas.push({ tabela, colunas });
        if (banco.semTamanho && colunas.includes("pack_size")) {
          return Promise.resolve({ data: null, error: { code: "42703", message: "column does not exist" } }).then(ok);
        }
        const data = tabela === "products_catalog" ? banco.catalogo : banco.itens;
        return Promise.resolve({ data, error: null }).then(ok);
      };
      return cadeia;
    },
  }),
}));

import { buscarProduto } from "./produto-actions";

afterEach(() => {
  vi.unstubAllGlobals();
  banco.semTamanho = false;
  banco.consultas = [];
  banco.catalogo = null;
  banco.itens = [];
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

describe("buscarProduto: tamanho da embalagem (0033)", () => {
  const compra = (preco: number, size: number | null, unit: string | null) => ({
    nome: "Requeijão",
    preco,
    comprado_em: "2026-11-20T10:00:00Z",
    pack_size: size,
    pack_unit: unit,
  });

  it("devolve o tamanho de cada compra e a sugestão do catálogo", async () => {
    banco.catalogo = { name: "Requeijão", brand: null, category: null, image_url: null, unit: null, last_paid_price: 9, pack_size: "200.000", pack_unit: "g" };
    banco.itens = [compra(9, 200, "g"), compra(5, null, null)];
    const r = await buscarProduto("7891000100103");
    expect(r).toMatchObject({ encontrado: true });
    if (!("produto" in r)) throw new Error("esperava produto");
    expect(r.produto.embalagem).toEqual({ tamanho: 200, unidade: "g" });
    expect(r.historico.map((h) => h.embalagem)).toEqual([{ tamanho: 200, unidade: "g" }, null]);
  });

  it("antes da 0033: repete sem as colunas novas e o produto conhecido continua conhecido", async () => {
    banco.semTamanho = true;
    banco.catalogo = { name: "Requeijão", brand: null, category: null, image_url: null, unit: null, last_paid_price: 9 };
    banco.itens = [{ nome: "Requeijão", preco: 9, comprado_em: "2026-11-20T10:00:00Z" }];
    const r = await buscarProduto("7891000100103");
    expect(r).toMatchObject({ encontrado: true, produto: { nome: "Requeijão", embalagem: null } });
    expect(banco.consultas.filter((c) => c.colunas.includes("pack_size"))).toHaveLength(2);
    expect(banco.consultas.filter((c) => !c.colunas.includes("pack_size"))).toHaveLength(2);
  });
});
