import { describe, expect, it } from "vitest";
import { normalizarEan, textoDoHistorico } from "./produtos";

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
