import { describe, expect, it, vi } from "vitest";
import { adaptarOpenFoodFacts, buscarProdutoEmCascata, normalizarEan, type Produto } from "./produtos";

const leite: Produto = { ean: "7891000100103", nome: "Leite", marca: "X", categoria: null, imagemUrl: null, unidade: null };

describe("normalizarEan", () => {
  it("aceita 8 a 14 digitos e ignora separadores", () => {
    expect(normalizarEan(" 789-1000100103 ")).toBe("7891000100103");
    expect(normalizarEan("123")).toBeNull();
    expect(normalizarEan("abc")).toBeNull();
  });
});

describe("buscarProdutoEmCascata", () => {
  it("para na primeira fonte que acha", async () => {
    const off = vi.fn();
    const r = await buscarProdutoEmCascata("7891000100103", [
      { fonte: "catalogo", buscar: async () => leite },
      { fonte: "openfoodfacts", buscar: off },
    ]);
    expect(r).toEqual({ encontrado: true, fonte: "catalogo", produto: leite });
    expect(off).not.toHaveBeenCalled();
  });

  it("cai para a proxima quando a fonte nao acha ou lanca", async () => {
    const r = await buscarProdutoEmCascata("7891000100103", [
      { fonte: "catalogo", buscar: async () => null },
      { fonte: "openfoodfacts", buscar: async () => { throw new Error("fora do ar"); } },
      { fonte: "cosmos", buscar: async () => leite },
    ]);
    expect(r).toMatchObject({ encontrado: true, fonte: "cosmos" });
  });

  it("EAN invalido nao consulta nada", async () => {
    const f = vi.fn();
    const r = await buscarProdutoEmCascata("12", [{ fonte: "catalogo", buscar: f }]);
    expect(r.encontrado).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("adaptarOpenFoodFacts", () => {
  it("preenche nome, marca, categoria e so aceita imagem https", () => {
    const p = adaptarOpenFoodFacts("7891000100103", {
      status: 1,
      product: { product_name_pt: " Leite Integral ", brands: "Marca A, Marca B", categories: "Laticinios, Leites", image_front_small_url: "http://x/y.jpg" },
    });
    expect(p).toMatchObject({ nome: "Leite Integral", marca: "Marca A", categoria: "Laticinios", imagemUrl: null });
  });
  it("status 0 ou sem nome = nao achou", () => {
    expect(adaptarOpenFoodFacts("1", { status: 0 })).toBeNull();
    expect(adaptarOpenFoodFacts("1", { status: 1, product: {} })).toBeNull();
  });
});
