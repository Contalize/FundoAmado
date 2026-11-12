import { describe, expect, it } from "vitest";
import {
  calcularCustosDocumentacaoImovel,
  calcularFinanciamentoImovel,
  analisarComprometimentoRenda,
  simularCenarioCompletoImovel,
} from "./imovel";

describe("Motor de Imóvel — Financiamento SAC vs. PRICE", () => {
  it("SAC: amortização constante, primeira parcela maior e parcelas decrescentes", () => {
    // Imóvel R$ 500.000, Entrada R$ 100.000 -> Financiado R$ 400.000
    // Prazo 360 meses (30 anos), Taxa 10,5% a.a. (~0,834% a.m.)
    const res = calcularFinanciamentoImovel({
      valorImovel: 500000,
      entrada: 100000,
      prazoMeses: 360,
      taxaJurosAnualPct: 10.5,
    });

    expect(res.valorFinanciado).toBe(400000);
    expect(res.sac.primeiraParcela).toBeGreaterThan(res.sac.ultimaParcela);
    expect(res.sac.amortizacaoMensal).toBeCloseTo(400000 / 360, 2);
    // Na SAC, o total pago de juros é menor que na PRICE
    expect(res.sac.totalPago).toBeLessThan(res.price.totalPago);
    expect(res.sac.totalJuros).toBeLessThan(res.price.totalJuros);
  });

  it("PRICE: parcelas constantes durante todo o prazo", () => {
    const res = calcularFinanciamentoImovel({
      valorImovel: 300000,
      entrada: 60000,
      prazoMeses: 240,
      taxaJurosAnualPct: 10.0,
    });

    expect(res.price.parcelaFixa).toBeGreaterThan(0);
    expect(res.price.totalPago).toBeCloseTo(res.price.parcelaFixa * 240, 0);
  });

  it("sem financiamento (compra 100% à vista)", () => {
    const res = calcularFinanciamentoImovel({
      valorImovel: 400000,
      entrada: 400000,
      prazoMeses: 360,
      taxaJurosAnualPct: 10.5,
    });

    expect(res.valorFinanciado).toBe(0);
    expect(res.sac.primeiraParcela).toBe(0);
    expect(res.price.parcelaFixa).toBe(0);
  });
});

describe("Motor de Imóvel — Custos Invisíveis de Documentação e Cartório", () => {
  it("calcula ITBI, Escritura + Registro e Taxa de Avaliação", () => {
    // Imóvel R$ 500.000
    // ITBI padrão 3% = R$ 15.000
    // Escritura/Registro ~1.5% = R$ 7.500
    // Taxa do banco = R$ 3.500
    const custos = calcularCustosDocumentacaoImovel({
      valorImovel: 500000,
      itbiPct: 3.0,
      escrituraRegistroPct: 1.5,
      taxaAvaliacaoBancaria: 3500,
      primeiroImovelDesconto50: false,
    });

    expect(custos.itbi).toBe(15000);
    expect(custos.escrituraRegistro).toBe(7500);
    expect(custos.taxaAvaliacao).toBe(3500);
    expect(custos.totalDocumentacao).toBe(26000);
  });

  it("aplica desconto legal de 50% nas taxas de cartório na compra do 1º imóvel (Lei 6.015/73 art. 290)", () => {
    const custos = calcularCustosDocumentacaoImovel({
      valorImovel: 400000,
      itbiPct: 3.0,
      escrituraRegistroPct: 1.5,
      primeiroImovelDesconto50: true,
    });

    // 1.5% de 400.000 = 6.000 -> com 50% = 3.000
    expect(custos.escrituraRegistro).toBe(3000);
    expect(custos.descontoPrimeiroImovel).toBe(3000);
  });
});

describe("Motor de Imóvel — Comprometimento de Renda e Cenário Completo", () => {
  it("alerta se parcela ultrapassa teto bancário de 30% da renda familiar", () => {
    // Renda R$ 10.000 -> Teto R$ 3.000
    const ok = analisarComprometimentoRenda(2800, 10000);
    expect(ok.aprovadoBancario).toBe(true);
    expect(ok.pctComprometimento).toBe(28);

    const estourado = analisarComprometimentoRenda(3600, 10000);
    expect(estourado.aprovadoBancario).toBe(false);
    expect(estourado.pctComprometimento).toBe(36);
    expect(estourado.alerta).toContain("ultrapassa o limite prudencial de 30%");
  });

  it("simulação completa integra entrada real, documentos e parcelas", () => {
    const cenario = simularCenarioCompletoImovel({
      valorImovel: 400000,
      entradaPlanejada: 80000,
      prazoMeses: 360,
      taxaJurosAnualPct: 10.5,
      rendaFamiliar: 12000,
      primeiroImovelDesconto50: true,
      reservaMudancaPct: 3.0,
    });

    expect(cenario.valorFinanciado).toBe(320000);
    expect(cenario.desembolsoInicialTotal).toBeGreaterThan(80000); // entrada + docs + mudança
    expect(cenario.comprometimentoSac.aprovadoBancario).toBeDefined();
    expect(cenario.comprometimentoPrice.aprovadoBancario).toBeDefined();
  });
});
