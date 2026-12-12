import { describe, expect, it } from "vitest";
import { dividirIgual, limparNome, textoDaDivisao } from "./racha";

const soma = (v: number[]) => Math.round(v.reduce((s, x) => s + x * 100, 0)) / 100;

describe("dividirIgual", () => {
  it("fecha nos centavos: o centavo que sobra vai para as primeiras pessoas", () => {
    expect(dividirIgual(100, 3)).toEqual([33.34, 33.33, 33.33]);
    expect(soma(dividirIgual(100, 3))).toBe(100);
  });

  it("divisão exata e total menor que o número de pessoas", () => {
    expect(dividirIgual(300, 6)).toEqual([50, 50, 50, 50, 50, 50]);
    expect(dividirIgual(0.01, 2)).toEqual([0.01, 0]);
  });

  it("soma sempre o total, sem erro de ponto flutuante", () => {
    for (const [total, n] of [
      [182.47, 7],
      [0.1 + 0.2, 3],
      [9999.99, 11],
    ] as const) {
      expect(soma(dividirIgual(total, n))).toBe(Math.round(total * 100) / 100);
    }
  });

  it("total inválido ou ninguém: nenhuma parte", () => {
    expect(dividirIgual(0, 3)).toEqual([]);
    expect(dividirIgual(-10, 3)).toEqual([]);
    expect(dividirIgual(Number.NaN, 3)).toEqual([]);
    expect(dividirIgual(100, 0)).toEqual([]);
    expect(dividirIgual(100, 2.5)).toEqual([]);
  });
});

describe("textoDaDivisao", () => {
  it("diz o total, quantas pessoas e a parte de cada uma", () => {
    const t = textoDaDivisao("Churrasco", 100, [
      { nome: "Ana", valor: 50 },
      { nome: "Bia", valor: 50 },
    ]);
    expect(t).toContain("Churrasco");
    expect(t).toContain("2 pessoas");
    expect(t).toContain("para cada um");
    expect(t).toContain("• Bia");
  });

  it("partes diferentes (centavo a mais) não dizem 'para cada um'", () => {
    const t = textoDaDivisao("Churrasco", 100, [
      { nome: "Ana", valor: 33.34 },
      { nome: "Bia", valor: 33.33 },
      { nome: "Caio", valor: 33.33 },
    ]);
    expect(t).not.toContain("para cada um");
  });

  it("sem ninguém: texto vazio", () => {
    expect(textoDaDivisao("X", 10, [])).toBe("");
  });
});

describe("limparNome", () => {
  it("tira espaços e recusa vazio ou repetido", () => {
    expect(limparNome("  João   Pedro ", [])).toBe("João Pedro");
    expect(limparNome("   ", [])).toBeNull();
    expect(limparNome("ana", ["Ana"])).toBeNull();
  });
});
