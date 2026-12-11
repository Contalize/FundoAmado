import { afterEach, describe, expect, it, vi } from "vitest";

// `semTamanho`: simula o banco antes da 0033 (consulta que pede pack_size falha inteira com 42703).
const banco = vi.hoisted(() => ({
  semTamanho: false,
  consultas: [] as { tabela: string; colunas: string }[],
  filtros: [] as [string, unknown][],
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
      for (const m of ["in", "not", "order", "limit", "returns", "maybeSingle"]) cadeia[m] = () => cadeia;
      cadeia.eq = (coluna: string, valor: unknown) => {
        banco.filtros.push([`${tabela}.${coluna}`, valor]);
        return cadeia;
      };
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

import { buscarComprasParecidas, buscarProduto, buscarUltimaDoItem } from "./produto-actions";

afterEach(() => {
  vi.unstubAllGlobals();
  banco.semTamanho = false;
  banco.consultas = [];
  banco.filtros = [];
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
    expect(r.produto.embalagem).toEqual({ tamanho: 200, unidade: "g", pacote: 1 });
    expect(r.historico.map((h) => h.embalagem)).toEqual([{ tamanho: 200, unidade: "g", pacote: 1 }, null]);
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

describe("buscarComprasParecidas: comparar com…", () => {
  const compra = (nome: string, ean: string | null, preco: number, size: number, unit: string, count: number | null = null) => ({
    nome,
    ean,
    preco,
    comprado_em: "2026-11-10T10:00:00Z",
    pack_size: size,
    pack_unit: unit,
    pack_count: count,
  });

  it("acha o mesmo produto em outra embalagem e outro código, e não o Light nem o próprio código", async () => {
    banco.itens = [
      compra("Requeijão Cremoso 200g", "7891000200001", 9, 200, "g"),
      compra("Requeijão Light 200g", "7891000200002", 8, 200, "g"),
      compra("Requeijão Cremoso 400g", "7891000100103", 20, 400, "g"),
      compra("Papel higiênico folha dupla", "7891000300001", 18, 30, "m", 12),
    ];
    const r = await buscarComprasParecidas("Requeijão Cremoso 400g", "7891000100103");
    expect(r).toEqual({ compras: [expect.objectContaining({ ean: "7891000200001", preco: 9, embalagem: { tamanho: 200, unidade: "g", pacote: 1 } })] });
  });

  it("papel higiênico traz o multipacote (12 rolos de 30 m)", async () => {
    banco.itens = [compra("Papel Higiênico Folha Dupla 12 rolos", "7891000300001", 18, 30, "m", 12)];
    const r = await buscarComprasParecidas("Papel higienico folha dupla 24 rolos", "7891000300002");
    expect(r).toEqual({ compras: [expect.objectContaining({ embalagem: { tamanho: 30, unidade: "m", pacote: 12 } })] });
  });

  it("antes da 0033 (consulta falha) ou sem nome: lista vazia, sem erro; código ruim é recusado", async () => {
    banco.semTamanho = true;
    banco.itens = [compra("Requeijão Cremoso 200g", "7891000200001", 9, 200, "g")];
    expect(await buscarComprasParecidas("Requeijão Cremoso 400g", "7891000100103")).toEqual({ compras: [] });
    banco.semTamanho = false;
    expect(await buscarComprasParecidas("  ", "7891000100103")).toEqual({ compras: [] });
    expect(await buscarComprasParecidas("Leite", "123")).toEqual({ erro: "Código de barras inválido." });
  });
});

describe("buscarUltimaDoItem: mesmo item, qualquer marca", () => {
  const compra = (nome: string, preco: number, extra: object = {}) => ({
    nome,
    ean: null,
    preco,
    comprado_em: "2026-11-20T10:00:00Z",
    quantidade: null,
    pack_size: null,
    pack_unit: null,
    pack_count: null,
    ...extra,
  });

  it("acha pelo nome do item (sem acento nem caixa), traz o tamanho e a marca do catálogo do código", async () => {
    banco.itens = [compra("Pão", 8), compra("LEITE", 4.9, { ean: "7891000100103", pack_size: "1.000", pack_unit: "l" })];
    banco.catalogo = { brand: "Italac" };
    const r = await buscarUltimaDoItem("leite");
    expect(r).toEqual({
      ultima: { preco: 4.9, data: "2026-11-20", embalagem: { tamanho: 1, unidade: "l", pacote: 1 }, ean: "7891000100103", marca: "Italac" },
    });
  });

  it("só olha a família (household_id) e as listas dela", async () => {
    banco.itens = [compra("Leite", 4.9, { ean: "7891000100103" })];
    banco.catalogo = { brand: null };
    await buscarUltimaDoItem("Leite");
    expect(banco.filtros).toEqual(
      expect.arrayContaining([
        ["itens_compra.household_id", "h1"],
        ["products_catalog.household_id", "h1"],
      ]),
    );
  });

  it("nunca comprou: ultima nula; nome vazio ou enorme: nada é lido", async () => {
    banco.itens = [compra("Pão", 8)];
    expect(await buscarUltimaDoItem("Leite")).toEqual({ ultima: null });
    banco.consultas = [];
    expect(await buscarUltimaDoItem("  ")).toEqual({ ultima: null });
    expect(await buscarUltimaDoItem("x".repeat(81))).toEqual({ ultima: null });
    expect(banco.consultas).toEqual([]);
  });
});
