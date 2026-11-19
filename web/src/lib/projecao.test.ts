import { describe, expect, it } from "vitest";
import {
  comprometidoProximosMeses,
  compararMes,
  diasRestantesNoMes,
  mediaDeReceitasAnteriores,
  projetarMes,
  sobraPorDia,
  somarMeses,
  suaParte,
} from "./projecao";
import { fracaoDaParte } from "./divisao";

describe("somarMeses / compararMes", () => {
  it("vira o ano nos dois sentidos", () => {
    expect(somarMeses({ mes: 11, ano: 2026 }, 3)).toEqual({ mes: 2, ano: 2027 });
    expect(somarMeses({ mes: 2, ano: 2026 }, -3)).toEqual({ mes: 11, ano: 2025 });
    expect(somarMeses({ mes: 12, ano: 2026 }, 1)).toEqual({ mes: 1, ano: 2027 });
    expect(somarMeses({ mes: 1, ano: 2026 }, -1)).toEqual({ mes: 12, ano: 2025 });
  });

  it("compara mês e ano", () => {
    expect(compararMes({ mes: 9, ano: 2026 }, { mes: 10, ano: 2026 })).toBe(-1);
    expect(compararMes({ mes: 10, ano: 2026 }, { mes: 10, ano: 2026 })).toBe(0);
    expect(compararMes({ mes: 1, ano: 2027 }, { mes: 12, ano: 2026 })).toBe(1);
  });
});

describe("mediaDeReceitasAnteriores", () => {
  const recs = [
    { valor: 6500, data: "2026-09-30" },
    { valor: 6500, data: "2026-08-31" },
    { valor: 7000, data: "2026-07-31" },
    { valor: 9999, data: "2026-06-30" }, // 4 meses antes de outubro: fora
    { valor: 5000, data: "2026-10-05" }, // o próprio mês: fora
  ];

  it("média dos 3 meses anteriores ao mês visto", () => {
    expect(mediaDeReceitasAnteriores(recs, { mes: 10, ano: 2026 })).toBeCloseTo(6666.67, 2);
  });

  it("só conta os meses em que houve receita (app novo não tem 3 meses de zero)", () => {
    expect(mediaDeReceitasAnteriores([{ valor: 6000, data: "2026-09-10" }], { mes: 10, ano: 2026 })).toBe(6000);
  });

  it("sem histórico, zero", () => {
    expect(mediaDeReceitasAnteriores([], { mes: 10, ano: 2026 })).toBe(0);
  });

  it("atravessa a virada do ano", () => {
    const r = [{ valor: 3000, data: "2025-12-15" }];
    expect(mediaDeReceitasAnteriores(r, { mes: 2, ano: 2026 })).toBe(3000);
  });
});

describe("projetarMes", () => {
  const base = {
    receitas: [{ valor: 6500, status: "Pago" as const }],
    despesasLancadas: [1000, 500.5],
    fixosPendentes: [663.75],
    provisoesPendentes: [300],
    mediaReceitas: 6500,
  };

  it("sobra = receita esperada − lançado − o que ainda vem", () => {
    const p = projetarMes(base);
    expect(p.receitaEsperada).toBe(6500);
    expect(p.despesasLancadas).toBe(1500.5);
    expect(p.aindaVem).toBe(963.75);
    expect(p.sobra).toBe(4035.75);
  });

  it("receita a receber conta como esperada; a média só completa o que falta", () => {
    const p = projetarMes({
      ...base,
      receitas: [
        { valor: 4000, status: "Pago" },
        { valor: 1000, status: "A Pagar" },
      ],
    });
    expect(p.receitaRecebida).toBe(4000);
    expect(p.receitaAReceber).toBe(1000);
    expect(p.receitaEstimada).toBe(1500); // média 6500 − lançado 5000
    expect(p.receitaEsperada).toBe(6500);
  });

  it("receita lançada acima da média não é rebaixada pela média", () => {
    const p = projetarMes({ ...base, receitas: [{ valor: 8000, status: "Pago" }] });
    expect(p.receitaEstimada).toBe(0);
    expect(p.receitaEsperada).toBe(8000);
  });

  it("sem receita lançada, a média sustenta a projeção (e é marcada como estimada)", () => {
    const p = projetarMes({ ...base, receitas: [] });
    expect(p.receitaEstimada).toBe(6500);
    expect(p.receitaEsperada).toBe(6500);
  });

  it("sem receita e sem histórico, a receita esperada é zero e a sobra é só o que sai", () => {
    const p = projetarMes({ ...base, receitas: [], mediaReceitas: 0 });
    expect(p.receitaEsperada).toBe(0);
    expect(p.sobra).toBe(-2464.25); // 1.500,50 lançado + 963,75 que ainda vem
  });

  it("mês que fecha abaixo dá sobra negativa, em centavos exatos", () => {
    const p = projetarMes({ ...base, despesasLancadas: [6000.1, 0.2], fixosPendentes: [300.05], provisoesPendentes: [] });
    expect(p.sobra).toBe(199.65);
    const q = projetarMes({ ...base, despesasLancadas: [7000], fixosPendentes: [], provisoesPendentes: [] });
    expect(q.sobra).toBe(-500);
  });
});

describe("comprometidoProximosMeses: fixo lançado à mão (LOG-12)", () => {
  it("não conta o aluguel duas vezes quando ele já foi lançado à mão no mês, com a mesma regra da Sobra", () => {
    const r = comprometidoProximosMeses(
      {
        lancamentos: [{ valor: 2000, data: "2026-12-10", recorrente_id: null, descricao: "aluguel", categoria_id: "moradia" }],
        fixos: [{ id: "aluguel", valor: 2000, descricao: "Aluguel", categoria_id: "moradia" }],
        provisoes: [],
      },
      { mes: 11, ano: 2026 },
      2,
    );
    expect(r.map((m) => m.total)).toEqual([2000, 2000]);
    expect(r[0]).toMatchObject({ lancado: 2000, fixos: 0 });
  });

  it("sem descrição e categoria nos lançamentos, só o recorrente_id cobre (nada de casar campo vazio)", () => {
    const r = comprometidoProximosMeses(
      { lancamentos: [{ valor: 2000, data: "2026-12-10", recorrente_id: null }], fixos: [{ id: "a", valor: 2000 }], provisoes: [] },
      { mes: 11, ano: 2026 },
      1,
    );
    expect(r[0]).toMatchObject({ lancado: 2000, fixos: 2000 });
  });
});

describe("comprometidoProximosMeses", () => {
  const dados = {
    lancamentos: [
      { valor: 145, data: "2026-11-01", recorrente_id: null },
      { valor: 147.19, data: "2026-11-15", recorrente_id: null },
      { valor: 428.85, data: "2026-12-10", recorrente_id: "fx1" }, // fixo já lançado em dezembro
      { valor: 90, data: "2027-01-05", recorrente_id: null },
    ],
    fixos: [
      { id: "fx1", valor: 428.85 },
      { id: "fx2", valor: 95 },
    ],
    provisoes: [
      { valor: 2000, data_prevista: "2026-12-20" },
      { valor: 500, data_prevista: "2027-03-01" }, // fora da janela de 3 meses
    ],
  };

  it("lançado + fixos que faltam + provisões, mês a mês", () => {
    const r = comprometidoProximosMeses(dados, { mes: 10, ano: 2026 });
    expect(r.map((m) => [m.mes, m.ano])).toEqual([
      [11, 2026],
      [12, 2026],
      [1, 2027],
    ]);
    // novembro: 145 + 147,19 lançados; fixos 428,85 + 95 ainda sem lançamento
    expect(r[0]).toMatchObject({ lancado: 292.19, fixos: 523.85, provisoes: 0, total: 816.04 });
    // dezembro: fx1 já lançado (428,85) → só fx2 (95) falta; provisão 2000
    expect(r[1]).toMatchObject({ lancado: 428.85, fixos: 95, provisoes: 2000, total: 2523.85 });
    // janeiro: 90 lançado; os dois fixos
    expect(r[2]).toMatchObject({ lancado: 90, fixos: 523.85, provisoes: 0, total: 613.85 });
  });

  it("sem nada a vir, os fixos ativos ainda contam", () => {
    const r = comprometidoProximosMeses({ lancamentos: [], fixos: [{ id: "a", valor: 100 }], provisoes: [] }, { mes: 12, ano: 2026 }, 2);
    expect(r.map((m) => m.total)).toEqual([100, 100]);
    expect(r[0]).toMatchObject({ mes: 1, ano: 2027 });
  });
});

describe("diasRestantesNoMes / sobraPorDia", () => {
  it("conta hoje e o último dia", () => {
    expect(diasRestantesNoMes("2026-10-12")).toBe(20); // 31 − 12 + 1
    expect(diasRestantesNoMes("2026-10-31")).toBe(1);
    expect(diasRestantesNoMes("2026-02-10")).toBe(19); // fevereiro de 2026 tem 28 dias
    expect(diasRestantesNoMes("2028-02-10")).toBe(20); // bissexto
  });

  it("divide a sobra pelos dias; sem sobra, nada a dividir", () => {
    expect(sobraPorDia(2000, 20)).toBe(100);
    expect(sobraPorDia(1000, 3)).toBeCloseTo(333.33, 2);
    expect(sobraPorDia(-50, 10)).toBeNull();
    expect(sobraPorDia(0, 10)).toBeNull();
    expect(sobraPorDia(100, 0)).toBeNull();
  });
});

describe("Sobra de quem olha (E1)", () => {
  // O exemplo de AVALIACAO_FUNCOES_2026-11.md: A ganha 6.000 e B 4.000, cada um com o salário em "Só meu"; aluguel de
  // 3.000 da família, parte combinada 60/40.
  const membros = [
    { id: "A", partePct: 60 },
    { id: "B", partePct: 40 },
  ];
  const sobraDe = (quem: string, salario: number) => {
    const f = fracaoDaParte(membros, quem);
    return projetarMes({
      receitas: [{ valor: suaParte(salario, "member", f), status: "Pago" }],
      despesasLancadas: [suaParte(3000, "casal", f)],
      fixosPendentes: [],
      provisoesPendentes: [],
      mediaReceitas: 0,
    }).sobra;
  };

  it("cada um vê a renda dele menos a parte dele do aluguel", () => {
    expect(sobraDe("A", 6000)).toBe(4200);
    expect(sobraDe("B", 4000)).toBe(2800);
  });

  it("o que é só da pessoa conta inteiro; da família, pela parte", () => {
    expect(suaParte(100, "member", 0.6)).toBe(100);
    expect(suaParte(100, "casal", 0.6)).toBe(60);
    expect(suaParte(100, "casal", 1 / 3)).toBe(33.33);
  });
});
