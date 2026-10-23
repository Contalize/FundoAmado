import { describe, expect, it } from "vitest";
import { fmtBRL, fmtBRLCompacto, fmtDataBR, fmtDataHoraTs, fmtDataTs, mesCurto } from "./format";

describe("fmtDataHoraTs", () => {
  it("data e hora em Brasília", () => {
    expect(fmtDataHoraTs("2026-10-10T15:30:00Z")).toBe("10/10/2026 12:30");
  });

  it("vazio vira vazio", () => {
    expect(fmtDataHoraTs("")).toBe("");
  });
});

describe("fmtBRL", () => {
  it("formata valor positivo em real", () => {
    expect(fmtBRL(1234.5)).toBe("R$ 1.234,50");
  });

  it("trata 0 (ou outro valor falsy) como zero, não NaN/undefined", () => {
    expect(fmtBRL(0)).toBe("R$ 0,00");
  });
});

describe("fmtDataBR", () => {
  it("converte ISO (YYYY-MM-DD) pra dd/mm/aaaa", () => {
    expect(fmtDataBR("2026-09-22")).toBe("22/09/2026");
  });

  it("string vazia vira string vazia (não gera NaN/undefined)", () => {
    expect(fmtDataBR("")).toBe("");
  });
});

describe("fmtDataTs", () => {
  it("string vazia vira string vazia", () => {
    expect(fmtDataTs("")).toBe("");
  });

  it("converte pro fuso de Brasília, não UTC (pode mudar o dia)", () => {
    // 02:30 UTC = 23:30 do dia anterior em Brasília (UTC-3, sem horário de verão).
    expect(fmtDataTs("2026-01-15T02:30:00.000Z")).toBe("14/01/2026");
    expect(fmtDataTs("2026-01-15T12:00:00.000Z")).toBe("15/01/2026");
  });
});

describe("fmtBRLCompacto", () => {
  it("abrevia milhares e arredonda o resto", () => {
    expect(fmtBRLCompacto(2643.74)).toBe("2,6 mil");
    expect(fmtBRLCompacto(292.2)).toBe("292");
    expect(fmtBRLCompacto(80000)).toBe("80,0 mil");
    expect(fmtBRLCompacto(0)).toBe("0");
  });
});

describe("mesCurto", () => {
  it("três letras minúsculas", () => {
    expect(mesCurto(10)).toBe("out");
    expect(mesCurto(3)).toBe("mar");
  });
});
