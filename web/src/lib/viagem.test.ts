import { describe, it, expect } from "vitest";
import {
  calcularCustoCambio,
  compararModalidadesCambio,
  consolidarOrcamentoViagem,
  type ItemOrcamentoViagem,
} from "./viagem";

describe("Super-Módulo de Viagem & Câmbio (viagem.ts)", () => {
  it("calcula taxa efetiva com spread e IOF para cartão de crédito tradicional", () => {
    // 1000 USD @ taxa comercial 5.00
    // spread padrao 5% => 5.25
    // base = 5250, IOF 4.38% = 229.95 => total = 5479.95
    const res = calcularCustoCambio({
      moedaEstrangeira: 1000,
      taxaComercial: 5.0,
      modalidade: "cartao_credito_tradicional",
    });

    expect(res.taxaComSpread).toBe(5.25);
    expect(res.valorBaseReais).toBe(5250);
    expect(res.valorIofReais).toBe(229.95);
    expect(res.totalReais).toBe(5479.95);
    expect(res.taxaEfetiva).toBe(5.48);
  });

  it("calcula taxa efetiva para conta global (IOF 1.1% e spread 1.8%)", () => {
    // 1000 USD @ 5.00
    // spread 1.8% => 5.09
    // base = 5090, IOF 1.1% = 55.99 => total = 5145.99
    const res = calcularCustoCambio({
      moedaEstrangeira: 1000,
      taxaComercial: 5.0,
      modalidade: "conta_global_debito",
    });

    expect(res.taxaComSpread).toBe(5.09);
    expect(res.valorBaseReais).toBe(5090);
    expect(res.valorIofReais).toBe(55.99);
    expect(res.totalReais).toBe(5145.99);
  });

  it("compara modalidades e calcula economia substancial da conta global vs cartão tradicional", () => {
    const comp = compararModalidadesCambio(2000, 5.5);
    expect(comp.resultados).toHaveLength(3);

    // Conta global deve ser estritamente mais barata que cartão de crédito tradicional
    const cartao = comp.resultados.find((r) => r.modalidade === "cartao_credito_tradicional")!;
    const global = comp.resultados.find((r) => r.modalidade === "conta_global_debito")!;
    expect(global.totalReais).toBeLessThan(cartao.totalReais);
    expect(comp.economiaVsCartaoCredito).toBeGreaterThan(0);
    expect(comp.pctEconomia).toBeGreaterThan(5); // economia > 5% no CET
  });

  it("consolida orçamento por categorias, separando compartilhado e individual e calculando diárias", () => {
    const itens: ItemOrcamentoViagem[] = [
      { categoria: "passagens", descricao: "Voo Ida e Volta", valorReais: 6000, compartilhado: false },
      { categoria: "hospedagem", descricao: "Hotel 10 diárias", valorReais: 5000, compartilhado: true },
      { categoria: "alimentacao", descricao: "Refeições e jantares", valorReais: 3000, compartilhado: true },
      { categoria: "passeios", descricao: "Ingressos museus", valorReais: 1000, compartilhado: true },
    ];

    const resumo = consolidarOrcamentoViagem(itens, 10, 2);

    expect(resumo.dias).toBe(10);
    expect(resumo.numeroViajantes).toBe(2);
    expect(resumo.totalGeral).toBe(15000);
    expect(resumo.totalCompartilhado).toBe(9000);
    expect(resumo.totalIndividual).toBe(6000);
    expect(resumo.custoMedioPorPessoa).toBe(7500);
    expect(resumo.custoMedioPorDia).toBe(1500);
    expect(resumo.custoPorPessoaPorDia).toBe(750);
    expect(resumo.reservaSugerida10Pct).toBe(1500);
  });
});
