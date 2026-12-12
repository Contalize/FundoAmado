import { describe, expect, it } from "vitest";
import { dividirIgual, dividirPorItem, dividirPorPesos, limparNome, quemDeveAQuem, textoDaDivisao } from "./racha";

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

describe("dividirPorPesos", () => {
  const fecha = (v: number[]) => v.reduce((s, x) => s + Math.round(x * 100), 0);

  it("casal conta como dois e os centavos fecham", () => {
    expect(dividirPorPesos(100, [2, 1, 1])).toEqual([50, 25, 25]);
    expect(fecha(dividirPorPesos(100, [1, 1, 1]))).toBe(10000);
    expect(fecha(dividirPorPesos(0.05, [2, 3, 2]))).toBe(5);
  });
  it("peso zero não paga; tudo zero não divide", () => {
    expect(dividirPorPesos(10, [1, 0])).toEqual([10, 0]);
    expect(dividirPorPesos(10, [0, 0])).toEqual([]);
  });
});

describe("dividirPorItem", () => {
  it("cada item entre quem consumiu; sem marcação é de todos", () => {
    const r = dividirPorItem(100, 4, [
      { total: 60, quem: [] },
      { total: 40, quem: [0, 1] },
    ]);
    expect(r).toEqual([35, 35, 15, 15]);
  });
  it("valor pago diferente da soma dos itens segue a proporção e fecha no centavo", () => {
    const r = dividirPorItem(97.99, 3, [
      { total: 33.33, quem: [0] },
      { total: 66.67, quem: [1, 2] },
    ]);
    expect(r.reduce((s, x) => s + Math.round(x * 100), 0)).toBe(9799);
    expect(r[0]).toBeCloseTo(32.66, 1);
  });
  it("item sem preço não divide", () => {
    expect(dividirPorItem(10, 2, [{ total: 0, quem: [] }])).toEqual([]);
  });
});

describe("quemDeveAQuem", () => {
  it("dois pagadores e quatro pessoas: as transferências zeram os saldos", () => {
    const devido = [25, 25, 25, 25];
    const pago = [70, 30, 0, 0];
    const t = quemDeveAQuem(devido, pago);
    const saldo = pago.map((p, i) => p - devido[i]);
    for (const x of t) {
      saldo[x.de] += x.valor;
      saldo[x.para] -= x.valor;
    }
    expect(saldo.map((v) => Math.round(v * 100) + 0)).toEqual([0, 0, 0, 0]);
    expect(t.length).toBeLessThanOrEqual(3);
  });
});
