import { describe, expect, it } from "vitest";
import { adaptarOpenFoodFacts, normalizarEan, textoDoHistorico } from "./produtos";

// O formatador de moeda põe espaço sem quebra depois de "R$": o teste compara sem ligar para qual espaço.
const semNbsp = (s: string | null) => s?.replace(/ /g, " ") ?? null;

describe("normalizarEan", () => {
  it("aceita 8 a 14 digitos e ignora separadores", () => {
    expect(normalizarEan(" 789-1000100103 ")).toBe("7891000100103");
    expect(normalizarEan("123")).toBeNull();
    expect(normalizarEan("abc")).toBeNull();
  });
});

describe("textoDoHistorico", () => {
  it("as 3 últimas, da mais recente, e o menor preço quando foi mais barato que agora", () => {
    expect(
      semNbsp(textoDoHistorico([
        { preco: 5.9, data: "2026-11-02" },
        { preco: 5.49, data: "2026-10-20" },
        { preco: 5.29, data: "2026-10-01" },
        { preco: 6.1, data: "2026-09-10" },
      ])),
    ).toBe("Últimas: R$ 5,90 em 02/11 · R$ 5,49 em 20/10 · R$ 5,29 em 01/10 · menor R$ 5,29");
  });

  it("uma compra só, sem 'menor'; sem compra, nada", () => {
    expect(semNbsp(textoDoHistorico([{ preco: 4.9, data: "2026-11-02" }]))).toBe("Última: R$ 4,90 em 02/11");
    expect(textoDoHistorico([])).toBeNull();
  });
});

describe("adaptarOpenFoodFacts", () => {
  it("monta o nome com a quantidade, marca a sugestão e não traz imagem", () => {
    const p = adaptarOpenFoodFacts("7891000100103", {
      status: 1,
      product: { product_name: "Leite Condensado Integral", brands: "Nestlé, Moça", quantity: "395 g", image_url: "https://x/y.jpg" },
    });
    expect(p).toMatchObject({ nome: "Leite Condensado Integral 395 g", marca: "Nestlé", unidade: "395 g", sugerido: true });
    expect(p?.imagemUrl).toBeNull();
  });

  it("não repete a quantidade que o nome já traz e prefere o nome em português", () => {
    const p = adaptarOpenFoodFacts("1", {
      status: 1,
      product: { product_name: "Soda 2l", product_name_pt: "Refrigerante 2L", quantity: "2l" },
    });
    expect(p?.nome).toBe("Refrigerante 2L");
  });

  it("produto não encontrado, sem nome ou resposta estranha: null", () => {
    expect(adaptarOpenFoodFacts("1", { status: 0, status_verbose: "product not found" })).toBeNull();
    expect(adaptarOpenFoodFacts("1", { status: 1, product: { brands: "X" } })).toBeNull();
    expect(adaptarOpenFoodFacts("1", null)).toBeNull();
    expect(adaptarOpenFoodFacts("1", "<html>")).toBeNull();
  });

  it("nome longo cabe no campo da tela (80)", () => {
    const p = adaptarOpenFoodFacts("1", { status: 1, product: { product_name: "a".repeat(200) } });
    expect(p?.nome).toHaveLength(80);
  });
});
