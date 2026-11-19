import { describe, expect, it } from "vitest";
import { calcularDivisao, sugerirAcertosGrupo, type MembroDivisao, type DespesaDivisao } from "./divisao";
import { sugerirDistribuicaoOrcamento, resumoConvidados, custoPorConvidado, type ConvidadoGrupo } from "./convidados";
import { calcularTresBaldes, diasRestantesNoMes } from "./baldes";
import { interpretarTextoLivre } from "./lancamentos";
import { interpretarItemCompra, variacaoPreco } from "./compras";

// Gerador pseudo-aleatório com semente determinística (LCCG) para reprodução exata de falhas
function criarRng(seed = 123456789) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe("Motor de Stress — Divisão da Casa e Acertos Mínimos", () => {
  const rng = criarRng(42);

  it("Stress: 2.000 cenários aleatórios de divisão conservam centavos e fecham saldo em 0", () => {
    for (let c = 0; c < 2000; c++) {
      // De 1 a 8 membros
      const numMembros = 1 + Math.floor(rng() * 8);
      const membros: MembroDivisao[] = Array.from({ length: numMembros }, (_, i) => ({
        id: `m_${i}`,
        nome: `Membro ${i}`,
        partePct: null, // partes iguais ou combinada
      }));

      // 50% dos casos com partes combinadas
      if (rng() > 0.5 && numMembros > 1) {
        let restante = 100;
        for (let i = 0; i < numMembros - 1; i++) {
          const fatia = Math.floor(rng() * (restante / (numMembros - i)));
          membros[i].partePct = fatia;
          restante -= fatia;
        }
        membros[numMembros - 1].partePct = restante;
      }

      // De 0 a 50 despesas com valores quebrados
      const numDespesas = Math.floor(rng() * 50);
      const despesas: DespesaDivisao[] = Array.from({ length: numDespesas }, (_, i) => {
        const pagadorIdx = Math.floor(rng() * numMembros);
        const valorReais = Math.round((rng() * 5000 + 0.01) * 100) / 100;
        return {
          id: `d_${i}`,
          data: "2026-11-10",
          descricao: `Item ${i}`,
          valor: valorReais,
          categoria_id: `cat_${Math.floor(rng() * 5)}`,
          pago_por: membros[pagadorIdx].id,
          resp_type: "casal",
          tipo: "Despesa",
          status_pagamento: "Pago",
        };
      });

      const resultado = calcularDivisao({
        membros,
        despesas,
        acertos: [],
        nivel1PorCategoria: new Map(),
        inicio: "2026-11-01",
        fimExclusivo: "2026-12-01",
      });

      // 1. Conservação do total
      const somaPartes = Math.round(resultado.porMembro.reduce((acc, m) => acc + m.parte, 0) * 100) / 100;
      expect(somaPartes).toBe(resultado.total);

      // 2. Fechamento contábil do saldo (soma dos saldos deve ser zero absoluto em centavos)
      const somaCentavosSaldo = Object.values(resultado.saldo).reduce((acc, s) => acc + Math.round(s * 100), 0);
      expect(somaCentavosSaldo).toBe(0);

      // 3. Algoritmo de acertos mínimos zera o saldo de todos
      if (!resultado.equilibrado) {
        const acertos = sugerirAcertosGrupo(membros, resultado.saldo);
        // Não pode precisar de mais de N-1 transferências
        expect(acertos.length).toBeLessThanOrEqual(numMembros - 1);

        // Aplica os acertos no saldo e confere se todos zeram
        const saldoAposAcertos = { ...resultado.saldo };
        for (const a of acertos) {
          saldoAposAcertos[a.de] = Math.round((saldoAposAcertos[a.de] + a.valor) * 100) / 100;
          saldoAposAcertos[a.para] = Math.round((saldoAposAcertos[a.para] - a.valor) * 100) / 100;
        }
        for (const m of membros) {
          expect(Math.abs(saldoAposAcertos[m.id])).toBeLessThanOrEqual(0.01);
        }
      }
    }
  });

  it("Stress: números gigantes e dízimas periódicas não perdem centavos na divisão", () => {
    const afonso: MembroDivisao = { id: "a", nome: "Afonso", partePct: null };
    const mariana: MembroDivisao = { id: "m", nome: "Mariana", partePct: null };
    const tereza: MembroDivisao = { id: "t", nome: "Tereza", partePct: null };

    // Divisão de R$ 0,01 entre 3 pessoas
    const r1 = calcularDivisao({
      membros: [afonso, mariana, tereza],
      despesas: [{
        id: "d1",
        data: "2026-11-01",
        descricao: "Centavo único",
        valor: 0.01,
        categoria_id: null,
        pago_por: "a",
        resp_type: "casal",
        tipo: "Despesa",
        status_pagamento: "Pago",
      }],
      acertos: [],
      nivel1PorCategoria: new Map(),
      inicio: "2026-11-01",
      fimExclusivo: "2026-12-01",
    });
    expect(r1.porMembro.reduce((s, m) => s + m.parte, 0)).toBe(0.01);
    expect(r1.saldo.a).toBe(0); // Afonso pagou 0.01 e sua parte foi 0.01, saldo zerado
    expect(Object.values(r1.saldo).reduce((acc, v) => acc + Math.round(v * 100), 0)).toBe(0);

    // Divisão de R$ 10.000.000,01
    const r2 = calcularDivisao({
      membros: [afonso, mariana, tereza],
      despesas: [{
        id: "d2",
        data: "2026-11-01",
        descricao: "Grande compra",
        valor: 10000000.01,
        categoria_id: null,
        pago_por: "m",
        resp_type: "casal",
        tipo: "Despesa",
        status_pagamento: "Pago",
      }],
      acertos: [],
      nivel1PorCategoria: new Map(),
      inicio: "2026-11-01",
      fimExclusivo: "2026-12-01",
    });
    expect(r2.porMembro.reduce((s, m) => s + m.parte, 0)).toBe(10000000.01);
  });
});

describe("Motor de Stress — Rateio de Orçamento de Projetos / Casamento / Reforma", () => {
  const rng = criarRng(999);

  it("Stress: 1.000 rateios aleatórios fecham 100% dos centavos no orçamento total", () => {
    for (let i = 0; i < 1000; i++) {
      const orcamentoTotal = Math.round((rng() * 200000 + 1) * 100) / 100;
      const numEtapas = 1 + Math.floor(rng() * 25);
      const etapas = Array.from({ length: numEtapas }, (_, idx) => ({
        id: `etapa_${idx}`,
        nome: `Etapa ${idx} ${idx % 3 === 0 ? "buffet" : idx % 2 === 0 ? "reforma" : "geral"}`,
        orcado: 0,
      }));

      const distribuidas = sugerirDistribuicaoOrcamento(orcamentoTotal, etapas);

      // Soma das etapas orçadas DEVE bater exatamente com o orçamento total
      const somaOrcado = Math.round(distribuidas.reduce((acc, e) => acc + e.orcado, 0) * 100) / 100;
      expect(somaOrcado).toBe(orcamentoTotal);

      // Nenhuma etapa pode ficar negativa
      for (const e of distribuidas) {
        expect(e.orcado).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("Stress: convidados e crianças fracionárias calculam sem quebrar", () => {
    for (let i = 0; i < 500; i++) {
      const numGrupos = Math.floor(rng() * 40);
      const grupos: ConvidadoGrupo[] = Array.from({ length: numGrupos }, (_, gIdx) => ({
        id: `g_${gIdx}`,
        group_name: `Família ${gIdx}`,
        side: gIdx % 2 === 0 ? "Afonso" : "Mariana",
        adults: Math.floor(rng() * 6),
        children: Math.floor(rng() * 4),
        status: rng() > 0.6 ? "confirmado" : rng() > 0.3 ? "pendente" : "recusado",
        dietary_notes: null,
      }));

      const r = resumoConvidados(grupos);
      expect(r.totalPessoas).toBe(r.confirmadosPessoas + r.pendentesPessoas + r.recusadosPessoas);
      expect(r.pagantesBuffetEquivalente).toBeGreaterThanOrEqual(0);

      const orcamento = Math.round(rng() * 80000 * 100) / 100;
      const custoPorPessoa = custoPorConvidado(orcamento, r.pagantesBuffetEquivalente);
      expect(Number.isFinite(custoPorPessoa)).toBe(true);
      expect(custoPorPessoa).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("Motor de Stress — 3 Baldes (Fixos / Futuro / Flex)", () => {
  const rng = criarRng(777);

  it("Stress: 1.000 combinações extremas de renda, fixos e aportes mantêm consistência", () => {
    for (let i = 0; i < 1000; i++) {
      const renda = Math.round(rng() * 30000 * 100) / 100;
      const fixos = Math.round(rng() * 40000 * 100) / 100;
      const provisoes = Math.round(rng() * 10000 * 100) / 100;
      const aportes = Math.round(rng() * 10000 * 100) / 100;
      const despesasFlex = Math.round(rng() * 20000 * 100) / 100;
      const diaAtual = 1 + Math.floor(rng() * 31);
      const totalDias = 30;

      const r = calcularTresBaldes({
        rendaMes: renda,
        fixosMes: fixos,
        provisoesMes: provisoes,
        aportesMetasMes: aportes,
        variavelRealizadoMes: despesasFlex,
        diasRestantes: Math.max(1, totalDias - diaAtual),
      });

      // Validações de integridade
      expect(Number.isFinite(r.flexTotal)).toBe(true);
      expect(Number.isFinite(r.flexRestante)).toBe(true);
      expect(Number.isFinite(r.flexPorDia)).toBe(true);
      expect(Number.isFinite(r.flexPorSemana)).toBe(true);
      expect(r.flexTotal).toBeGreaterThanOrEqual(0);

      // Percentuais
      expect(r.pctFixos).toBeGreaterThanOrEqual(0);
      expect(r.pctFuturo).toBeGreaterThanOrEqual(0);
      expect(r.pctFlex).toBeGreaterThanOrEqual(0);
      expect(r.pctFlex).toBeLessThanOrEqual(100);

      // Consistência da sobra
      if (r.flexRestante > 0) {
        expect(r.temSobraParaMeta).toBe(true);
      } else {
        expect(r.temSobraParaMeta).toBe(false);
      }
    }
  });

  it("Stress: dias restantes em anos bissextos e viradas de mês", () => {
    // 29 de fevereiro de 2028 (bissexto)
    expect(diasRestantesNoMes(2, 2028, "2028-02-29")).toBe(1);
    expect(diasRestantesNoMes(2, 2028, "2028-02-01")).toBe(29);
    // 31 de dezembro
    expect(diasRestantesNoMes(12, 2026, "2026-12-31")).toBe(1);
    expect(diasRestantesNoMes(12, 2026, "2026-12-01")).toBe(31);
  });
});

describe("Motor de Stress — Resiliência de Entradas e Proteção contra ReDoS", () => {
  const formas = [{ id: "f1", nome: "Pix" }, { id: "f2", nome: "Débito" }];
  const categorias = [{ id: "c1", nome: "Alimentação", nivel1: "Despesa Variável" }];
  const interpretar = (p: string) => interpretarTextoLivre(p, { formas, categorias, porDescricao: {}, tipo: "Despesa" });

  it("Stress: parser de texto livre aceita strings caóticas sem lançar erro", () => {
    const payloads = [
      "222.333.444,55 mercado pix",
      "R$ 0,01 bala",
      "pão doce 15.50 débito",
      "123456789",
      "a".repeat(2000), // string longa
      "R$ ".repeat(100) + "50 café",
      "padaria 10,00 20,00 30,00 dinheiro",
      "!!!@@@###$$$%%% 45,90 pix moradia",
      "   99,99   ",
      ",,,... 12,00 ...,,,",
    ];

    for (const p of payloads) expect(typeof interpretar(p).descricao).toBe("string");
  });

  // Defesa contra ReDoS. Um regex com retrocesso exponencial (ou quadrático) leva segundos com 20 mil caracteres; o
  // limite de 1 s, somando todas as entradas, é folgado o bastante para não falhar numa máquina lenta.
  it("Stress: parser de texto livre interpreta entradas patológicas de 20 mil caracteres em menos de 1 s no total", () => {
    const patologicas = [
      "1" + ".234".repeat(5000) + ",5x", // milhar sem fim
      "9".repeat(20000),
      "1,1 ".repeat(5000), // milhares de candidatos a valor
      "R$ ".repeat(6000) + "x",
      ".;".repeat(10000) + "a", // pontuação que o corte das pontas varre
      " ".repeat(20000) + "café 45,90",
      "pix ".repeat(5000),
    ];

    const inicio = performance.now();
    for (const p of patologicas) expect(typeof interpretar(p).descricao).toBe("string");
    expect(performance.now() - inicio).toBeLessThan(1000);
  });

  it("Stress: parser da lista de compras extrai quantidade, unidade e preço em formatos caóticos", () => {
    const casos = [
      { entrada: "2 Leite Integral 5,90", nome: "Leite Integral", qtd: "2", preco: 5.9 },
      { entrada: "3.5kg Frango 18,90", nome: "Frango", qtd: "3.5 kg", preco: 18.9 },
      { entrada: "500g Café Torrado", nome: "Café Torrado", qtd: "500 g", preco: null },
      { entrada: "Detergente", nome: "Detergente", qtd: null, preco: null },
      { entrada: "10 un Sabonete 2,29", nome: "Sabonete", qtd: "10 un", preco: 2.29 },
    ];

    for (const c of casos) {
      const parsed = interpretarItemCompra(c.entrada);
      expect(parsed.nome).toBe(c.nome);
      expect(parsed.quantidade).toBe(c.qtd);
      expect(parsed.preco).toBe(c.preco);
      expect(parsed.secao).toBeDefined();
    }
  });

  it("Stress: variação de preço na gôndola suporta valores extremos sem divisão por zero", () => {
    expect(variacaoPreco(10, 0)).toBeNull();
    expect(variacaoPreco(0, 10)).toBeNull();
    expect(variacaoPreco(-5, 10)).toBeNull();
    expect(variacaoPreco(10, -5)).toBeNull();

    // Aumento acentuado de 20% (> 15% limiar de inflação)
    const vAlta = variacaoPreco(12, 10);
    expect(vAlta?.subiuMuito).toBe(true);
    expect(vAlta?.diffPct).toBe(20);

    // Queda de 25% (<= -5% limiar de desconto)
    const vBaixa = variacaoPreco(7.5, 10);
    expect(vBaixa?.maisBarato).toBe(true);
    expect(vBaixa?.diffPct).toBe(-25);

    // Sem variação
    expect(variacaoPreco(10, 10)).toBeNull();

    // Variação extrema (de R$ 0,01 para R$ 100,00)
    const vExtrema = variacaoPreco(100, 0.01);
    expect(vExtrema?.subiuMuito).toBe(true);
    expect(vExtrema?.diffPct).toBe(999900);
  });
});
