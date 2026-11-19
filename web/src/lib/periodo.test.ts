import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anoDaUrl, extratoDoMes, hojeSP, mesDaUrl, periodoAtual, rangeDoMes, somarDias } from "./periodo";

describe("rangeDoMes", () => {
  it("mês comum: fim exclusivo é o dia 1 do mês seguinte", () => {
    expect(rangeDoMes(3, 2026)).toEqual({ inicio: "2026-03-01", fimExclusivo: "2026-04-01" });
  });

  it("dezembro: fim exclusivo vira janeiro do ano seguinte", () => {
    expect(rangeDoMes(12, 2026)).toEqual({ inicio: "2026-12-01", fimExclusivo: "2027-01-01" });
  });

  it("padStart no mês de um dígito", () => {
    expect(rangeDoMes(1, 2026).inicio).toBe("2026-01-01");
  });
});

// Relógio fixo: o servidor roda em UTC, e das 21h à meia-noite em Brasília (UTC-3) o UTC já está no dia seguinte.
describe("hojeSP e periodoAtual", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("23h30 de 30/11 em Brasília (já 01/12 em UTC) ainda é novembro", () => {
    vi.setSystemTime(new Date("2026-12-01T02:30:00Z"));
    expect(hojeSP()).toBe("2026-11-30");
    expect(periodoAtual()).toEqual({ mes: 11, ano: 2026 });
  });

  it("23h59 de 31/12 em Brasília (já 01/01 em UTC) ainda é o ano velho", () => {
    vi.setSystemTime(new Date("2027-01-01T02:59:00Z"));
    expect(hojeSP()).toBe("2026-12-31");
    expect(periodoAtual()).toEqual({ mes: 12, ano: 2026 });
  });

  it("meia-noite em Brasília já é o dia seguinte", () => {
    vi.setSystemTime(new Date("2027-01-01T03:00:00Z"));
    expect(hojeSP()).toBe("2027-01-01");
    expect(periodoAtual()).toEqual({ mes: 1, ano: 2027 });
  });
});

describe("somarDias", () => {
  it("soma dias dentro do mesmo mês", () => {
    expect(somarDias("2026-09-22", 7)).toBe("2026-09-29");
  });

  it("vira o mês quando estoura o total de dias", () => {
    expect(somarDias("2026-09-28", 7)).toBe("2026-10-05");
  });

  it("vira o ano em dezembro", () => {
    expect(somarDias("2026-12-28", 7)).toBe("2027-01-04");
  });
});

describe("mesDaUrl e anoDaUrl", () => {
  it("aceitam valores plausíveis", () => {
    expect(mesDaUrl("9", 1)).toBe(9);
    expect(mesDaUrl("12", 1)).toBe(12);
    expect(anoDaUrl("2026", 2000)).toBe(2026);
  });

  it("fora da faixa, ausentes ou lixo caem no padrão (nunca uma data impossível)", () => {
    for (const ruim of ["0", "13", "99", "-1", "1.5", "abc", "", undefined]) {
      expect(mesDaUrl(ruim, 10), String(ruim)).toBe(10);
    }
    for (const ruim of ["1999", "2101", "20260", "abc", "", undefined]) {
      expect(anoDaUrl(ruim, 2026), String(ruim)).toBe(2026);
    }
  });
});

describe("extratoDoMes", () => {
  it("leva ao Extrato do mês da data, inclusive no mês seguinte (1ª parcela) e em outro ano", () => {
    expect(extratoDoMes("2026-11-05")).toBe("/lancamentos?mes=11&ano=2026");
    expect(extratoDoMes("2026-12-01")).toBe("/lancamentos?mes=12&ano=2026");
    expect(extratoDoMes("2027-01-01")).toBe("/lancamentos?mes=1&ano=2027");
  });

  it("data vazia ou fora da faixa: Extrato sem mês (o padrão da página vale)", () => {
    for (const ruim of ["", "abc", "1999-05-01", "2026-13-01", "2026-00-10"]) {
      expect(extratoDoMes(ruim), ruim).toBe("/lancamentos");
    }
  });
});
