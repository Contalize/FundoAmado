import { describe, expect, it } from "vitest";
import { fmtBRL } from "./format";
import { gastoAteODia, textoComparativo } from "./inicio";

const OUTUBRO = { mes: 10, ano: 2026 };

describe("gastoAteODia", () => {
  const linhas = [
    { data: "2026-10-01", valor: 100, tipo: "Despesa" },
    { data: "2026-10-04", valor: 50.25, tipo: "Despesa" },
    { data: "2026-10-05", valor: 900, tipo: "Despesa" },
    { data: "2026-10-02", valor: 5000, tipo: "Receita" },
    { data: "2026-11-01", valor: 70, tipo: "Despesa" },
  ];

  it("soma só despesas do mês, até o dia pedido (inclusive)", () => {
    expect(gastoAteODia(linhas, OUTUBRO, 4)).toBe(150.25);
  });

  it("sem dia, conta o mês inteiro", () => {
    expect(gastoAteODia(linhas, OUTUBRO)).toBe(1050.25);
  });

  it("não mistura outro mês", () => {
    expect(gastoAteODia(linhas, { mes: 11, ano: 2026 }, 4)).toBe(70);
  });
});

describe("textoComparativo", () => {
  it("mês em andamento compara com o mesmo trecho do anterior", () => {
    expect(textoComparativo(500, 620, OUTUBRO, 4)).toBe(`${fmtBRL(120)} a menos que de 1 a 4 de outubro`);
    expect(textoComparativo(700, 620, OUTUBRO, 4)).toBe(`${fmtBRL(80)} a mais que de 1 a 4 de outubro`);
  });

  it("no dia 1 não escreve 'de 1 a 1'", () => {
    expect(textoComparativo(10, 20, OUTUBRO, 1)).toBe(`${fmtBRL(10)} a menos que em 1º de outubro`);
  });

  it("dia que passa do fim do mês anterior compara com ele inteiro", () => {
    expect(textoComparativo(10, 20, { mes: 9, ano: 2026 }, 31)).toBe(`${fmtBRL(10)} a menos que em setembro`);
  });

  it("mês fechado compara com o anterior inteiro", () => {
    expect(textoComparativo(300, 300, OUTUBRO)).toBe("O mesmo que em outubro");
  });

  it("sem gasto no anterior não inventa variação", () => {
    expect(textoComparativo(300, 0, OUTUBRO, 4)).toBe("Sem gastos de 1 a 4 de outubro para comparar");
  });

  it("diferença de centavos não vira 'o mesmo' por arredondamento errado", () => {
    expect(textoComparativo(100.1, 100, OUTUBRO)).toBe(`${fmtBRL(0.1)} a mais que em outubro`);
  });
});
