import { describe, expect, it } from "vitest";
import { adaptarOpenFoodFacts, normalizarEan, sugerirItemDaLista, textoDaUltimaDoItem, subtituloDoProduto, textoDoHistorico, ultimaDoItem } from "./produtos";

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

describe("sugerirItemDaLista", () => {
  const EAN = "7891000100103";
  const item = (nome: string, extra: { ean?: string | null; comprado?: boolean } = {}) => ({ nome, ean: extra.ean ?? null, comprado: extra.comprado ?? false });

  it("o item que já tem o mesmo código vem primeiro, mesmo com outro nome e já no carrinho", () => {
    const itens = [item("Leite"), item("Bebida láctea", { ean: EAN, comprado: true })];
    expect(sugerirItemDaLista(itens, EAN, "Leite Integral Shefa 1 L")).toEqual({ nome: "Bebida láctea", motivo: "codigo" });
  });

  it("um único item cujo nome abre o nome do produto (sem acento, caixa nem tamanho)", () => {
    expect(sugerirItemDaLista([item("leite"), item("Pão")], "1", "Leite Integral Shefa 1 L")).toEqual({ nome: "leite", motivo: "nome" });
    expect(sugerirItemDaLista([item("Requeijão Cremoso")], "1", "REQUEIJAO CREMOSO 400g")).toEqual({ nome: "Requeijão Cremoso", motivo: "nome" });
  });

  it("dois itens que abrem o nome: sem sugestão", () => {
    expect(sugerirItemDaLista([item("Leite"), item("Leite integral")], "1", "Leite Integral Shefa 1 L")).toBeNull();
    expect(sugerirItemDaLista([item("Leite"), item("Leite")], "1", "Leite Shefa")).toBeNull();
  });

  it("nenhum item abre o nome: sem sugestão", () => {
    expect(sugerirItemDaLista([item("Pão")], "1", "Leite Shefa")).toBeNull();
    expect(sugerirItemDaLista([], "1", "Leite Shefa")).toBeNull();
  });

  it("só no início e por palavra inteira: 'Leite' não casa com 'Shefa Leite' nem 'Leiteria'", () => {
    expect(sugerirItemDaLista([item("Leite")], "1", "Shefa Leite Integral")).toBeNull();
    expect(sugerirItemDaLista([item("Leite")], "1", "Leiteria do Vale")).toBeNull();
  });

  it("item já no carrinho não é sugerido pelo nome (só pelo código)", () => {
    expect(sugerirItemDaLista([item("Leite", { comprado: true })], "1", "Leite Shefa")).toBeNull();
  });

  it("nome do item só com tamanho ou símbolos não casa com tudo", () => {
    expect(sugerirItemDaLista([item("1 L")], "1", "Leite Shefa")).toBeNull();
  });
});

describe("subtituloDoProduto", () => {
  it("a marca do código; sem marca, o nome do produto se for diferente do item; igual ao item ou sem catálogo, nada", () => {
    expect(subtituloDoProduto("Leite", { name: "Leite Integral Shefa 1 L", brand: "Shefa" })).toBe("Shefa");
    expect(subtituloDoProduto("Leite", { name: "Leite Integral Shefa 1 L", brand: null })).toBe("Leite Integral Shefa 1 L");
    expect(subtituloDoProduto("leite", { name: "LEITE", brand: null })).toBeNull();
    expect(subtituloDoProduto("Leite", undefined)).toBeNull();
  });
});

describe("ultimaDoItem e textoDaUltimaDoItem", () => {
  const c = (nome: string, preco: number | null, extra: object = {}) => ({ nome, ean: null, preco, comprado_em: "2026-11-02T10:00:00Z", ...extra });

  it("a mais nova com preço entre as de mesmo nome; sem preço ou sem compra, fora", () => {
    const r = ultimaDoItem([c("Pão", 8), c("leite", null), c("Leite", 4.9), c("LEITE", 5.5)], "Leite");
    expect(r?.preco).toBe(4.9);
    expect(ultimaDoItem([c("Leite", 4.9, { comprado_em: null })], "Leite")).toBeNull();
  });

  it("não junta 'Leite' com 'Leite condensado' nem com o nome de produto antigo", () => {
    expect(ultimaDoItem([c("Leite condensado", 6), c("Leite Italac 1 L", 4.9)], "Leite")).toBeNull();
  });

  it("texto com custo por base, marca e data; por litro/kg mostra a unidade; sem tamanho não inventa custo", () => {
    const base = { preco: 5.2, data: "2026-11-02", ean: null, marca: null };
    expect(semNbsp(textoDaUltimaDoItem({ ...base, embalagem: { tamanho: 1, unidade: "l", pacote: 1 }, marca: "Italac" }))).toBe(
      "R$ 5,20 · R$ 0,52 / 100 ml (Italac) em 02/11",
    );
    expect(semNbsp(textoDaUltimaDoItem({ ...base, embalagem: null }))).toBe("R$ 5,20 em 02/11");
    expect(semNbsp(textoDaUltimaDoItem({ ...base, embalagem: null, tipo: "kg" }))).toBe("R$ 5,20/kg em 02/11");
  });
});
