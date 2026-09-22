import { describe, expect, it } from "vitest";
import { hojeSP, periodoAtual, rangeDoMes } from "./periodo";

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

describe("hojeSP", () => {
  it("formato YYYY-MM-DD", () => {
    expect(hojeSP()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("periodoAtual", () => {
  it("mes/ano batem com hojeSP", () => {
    const [anoEsperado, mesEsperado] = hojeSP().split("-").map(Number);
    expect(periodoAtual()).toEqual({ mes: mesEsperado, ano: anoEsperado });
  });
});
