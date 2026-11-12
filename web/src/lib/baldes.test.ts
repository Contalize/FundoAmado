import { describe, expect, it } from "vitest";
import {
  arredondar,
  calcularTresBaldes,
  diasRestantesNoMes,
  marcosDeMeta,
  valorAporteDoMes,
} from "./baldes";

describe("calcularTresBaldes", () => {
  it("calcula os 3 baldes (Fixos, Futuro e Flex) e o Número Flex diário/semanal", () => {
    const res = calcularTresBaldes({
      rendaMes: 10000,
      fixosMes: 4500,
      provisoesMes: 800,
      aportesMetasMes: 1200,
      variavelRealizadoMes: 1500,
      diasRestantes: 10,
    });

    expect(res).toEqual({
      rendaMes: 10000,
      fixosMes: 4500,
      provisoesMes: 800,
      aportesMetasMes: 1200,
      futuroMes: 2000,
      flexTotal: 3500,
      variavelRealizadoMes: 1500,
      flexRestante: 2000,
      flexPorDia: 200,
      flexPorSemana: 1400,
      pctFixos: 45,
      pctFuturo: 20,
      pctFlex: 35,
      temSobraParaMeta: true,
    });
  });

  it("zera flexTotal quando fixos + futuro superam a renda do mês", () => {
    const res = calcularTresBaldes({
      rendaMes: 5000,
      fixosMes: 3800,
      provisoesMes: 1000,
      aportesMetasMes: 700,
      variavelRealizadoMes: 400,
      diasRestantes: 15,
    });

    expect(res.futuroMes).toBe(1700);
    expect(res.flexTotal).toBe(0);
    expect(res.flexRestante).toBe(-400);
    expect(res.flexPorDia).toBe(0);
    expect(res.flexPorSemana).toBe(0);
    expect(res.temSobraParaMeta).toBe(false);
    expect(res.pctFixos).toBe(76);
    expect(res.pctFuturo).toBe(34);
    expect(res.pctFlex).toBe(0);
  });

  it("zera flexPorDia e flexPorSemana quando o variável realizado estoura o flexTotal", () => {
    const res = calcularTresBaldes({
      rendaMes: 8000,
      fixosMes: 4000,
      provisoesMes: 500,
      aportesMetasMes: 500,
      variavelRealizadoMes: 3250.45,
      diasRestantes: 12,
    });

    expect(res.flexTotal).toBe(3000);
    expect(res.flexRestante).toBe(-250.45);
    expect(res.flexPorDia).toBe(0);
    expect(res.flexPorSemana).toBe(0);
    expect(res.temSobraParaMeta).toBe(false);
  });

  it("zera flexPorDia quando diasRestantes é 0 (mês encerrado), mantendo temSobraParaMeta", () => {
    const res = calcularTresBaldes({
      rendaMes: 6000,
      fixosMes: 3000,
      provisoesMes: 500,
      aportesMetasMes: 500,
      variavelRealizadoMes: 1200,
      diasRestantes: 0,
    });

    expect(res.flexRestante).toBe(800);
    expect(res.flexPorDia).toBe(0);
    expect(res.flexPorSemana).toBe(0);
    expect(res.temSobraParaMeta).toBe(true);
  });

  it("lida com renda zero sem divisão por zero nos percentuais", () => {
    const res = calcularTresBaldes({
      rendaMes: 0,
      fixosMes: 1500,
      provisoesMes: 200,
      aportesMetasMes: 300,
      variavelRealizadoMes: 100,
      diasRestantes: 20,
    });

    expect(res.pctFixos).toBe(0);
    expect(res.pctFuturo).toBe(0);
    expect(res.pctFlex).toBe(0);
    expect(res.flexTotal).toBe(0);
    expect(res.flexRestante).toBe(-100);
    expect(res.temSobraParaMeta).toBe(false);
  });

  it("arredonda centavos corretamente no cálculo diário e semanal", () => {
    const res = calcularTresBaldes({
      rendaMes: 5000,
      fixosMes: 2000,
      provisoesMes: 500,
      aportesMetasMes: 500,
      variavelRealizadoMes: 1000,
      diasRestantes: 3,
    });

    // flexRestante = 1000; 1000 / 3 = 333.33; * 7 = 2333.31
    expect(res.flexRestante).toBe(1000);
    expect(res.flexPorDia).toBe(333.33);
    expect(res.flexPorSemana).toBe(2333.31);
  });
});

describe("diasRestantesNoMes", () => {
  it("conta os dias restantes incluindo hoje quando está no mesmo mês", () => {
    // Outubro tem 31 dias; no dia 10 restam 22 dias (10..31)
    expect(diasRestantesNoMes(10, 2026, "2026-10-10")).toBe(22);
    expect(diasRestantesNoMes(10, 2026, "2026-10-31")).toBe(1);
  });

  it("retorna 0 para mês passado e o total de dias para mês futuro", () => {
    expect(diasRestantesNoMes(9, 2026, "2026-10-10")).toBe(0);
    expect(diasRestantesNoMes(11, 2026, "2026-10-10")).toBe(30);
  });
});

describe("valorAporteDoMes", () => {
  it("usa o aporte sugerido quando a meta tem prazo ativo", () => {
    expect(valorAporteDoMes({ tipo: "aporte", meses: 4, aporte: 250 }, 1000, 0)).toBe(250);
  });

  it("usa R$ 100 quando a meta não tem prazo, limitado ao que falta", () => {
    expect(valorAporteDoMes({ tipo: "sem_prazo" }, 1000, 0)).toBe(100);
    expect(valorAporteDoMes({ tipo: "sem_prazo" }, 1000, 960)).toBe(40);
  });

  it("retorna 0 quando a meta já foi batida", () => {
    expect(valorAporteDoMes({ tipo: "concluida" }, 1000, 1000)).toBe(0);
  });
});

describe("marcosDeMeta", () => {
  it("marca marcos atingidos e destaca o próximo marco (25% · 50% · 75% · 100%)", () => {
    expect(marcosDeMeta(60)).toEqual([
      { percentual: 25, atingido: true, proximo: false },
      { percentual: 50, atingido: true, proximo: false },
      { percentual: 75, atingido: false, proximo: true },
      { percentual: 100, atingido: false, proximo: false },
    ]);
  });

  it("marca todos atingidos em 100%", () => {
    expect(marcosDeMeta(100).every((m) => m.atingido && !m.proximo)).toBe(true);
  });
});

describe("arredondar", () => {
  it("arredonda para duas casas decimais e evita -0", () => {
    expect(arredondar(10.556)).toBe(10.56);
    expect(arredondar(-0)).toBe(0);
    expect(arredondar(Number.NaN)).toBe(0);
  });
});
