import { describe, expect, it } from "vitest";
import { aporteSugerido, textoAporte } from "./metas";

const HOJE = "2026-10-09";

describe("aporteSugerido em centavos (LOG-17)", () => {
  it("o arredondamento para cima não soma 1 centavo por erro de ponto flutuante", () => {
    expect(aporteSugerido(1150.7, 0, "2026-11-30", "2026-11-18")).toEqual({ tipo: "aporte", meses: 1, aporte: 1150.7 });
    expect(aporteSugerido(10000, 9999.3, "2026-11-30", "2026-11-18")).toEqual({ tipo: "aporte", meses: 1, aporte: 0.7 });
    expect(aporteSugerido(1000, 999.42, "2026-10-01", "2026-11-18")).toEqual({ tipo: "vencida", falta: 0.58 });
  });
});

describe("aporteSugerido", () => {
  it("divide o que falta pelos meses até a data alvo, contando o mês atual e o do prazo", () => {
    // outubro, novembro e dezembro = 3 aportes
    expect(aporteSugerido(3000, 0, "2026-12-30", HOJE)).toEqual({ tipo: "aporte", meses: 3, aporte: 1000 });
  });

  it("desconta o que já foi guardado", () => {
    expect(aporteSugerido(3000, 1500, "2026-12-30", HOJE)).toEqual({ tipo: "aporte", meses: 3, aporte: 500 });
  });

  it("prazo neste mesmo mês é um aporte só", () => {
    expect(aporteSugerido(900, 0, "2026-10-31", HOJE)).toEqual({ tipo: "aporte", meses: 1, aporte: 900 });
  });

  it("atravessa a virada de ano", () => {
    // out, nov, dez, jan, fev = 5
    expect(aporteSugerido(5000, 0, "2027-02-10", HOJE)).toMatchObject({ meses: 5, aporte: 1000 });
  });

  it("meta batida não pede aporte", () => {
    expect(aporteSugerido(3000, 3000, "2026-12-30", HOJE)).toEqual({ tipo: "concluida" });
    expect(aporteSugerido(3000, 3500, "2026-12-30", HOJE)).toEqual({ tipo: "concluida" });
  });

  it("sem data alvo não há como sugerir", () => {
    expect(aporteSugerido(3000, 0, null, HOJE)).toEqual({ tipo: "sem_prazo" });
  });

  it("prazo que já passou avisa quanto falta", () => {
    expect(aporteSugerido(3000, 1000, "2026-09-30", HOJE)).toEqual({ tipo: "vencida", falta: 2000 });
  });

  it("não perde centavos na divisão", () => {
    const r = aporteSugerido(1000, 0, "2026-12-30", HOJE);
    expect(r).toMatchObject({ tipo: "aporte", meses: 3 });
    if (r.tipo === "aporte") expect(r.aporte).toBeCloseTo(333.34, 2);
  });
});

describe("textoAporte", () => {
  it("escreve a frase de cada situação", () => {
    expect(textoAporte({ tipo: "concluida" })).toBe("Meta batida.");
    expect(textoAporte({ tipo: "sem_prazo" })).toContain("data alvo");
    expect(textoAporte({ tipo: "vencida", falta: 2000 })).toContain("2.000,00");
    expect(textoAporte({ tipo: "aporte", meses: 1, aporte: 900 })).toContain("por 1 mês");
    expect(textoAporte({ tipo: "aporte", meses: 3, aporte: 1000 })).toContain("por 3 meses");
  });
});
