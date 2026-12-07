import { describe, expect, it } from "vitest";
import {
  analisar,
  filtrarPorVisao,
  historicoTresBaldesAnual,
  mesesDaSerie,
  porOnde,
  resumirJornadaMes,
  serieDaCategoria,
  serieMensal,
} from "./analises";

describe("mesesDaSerie", () => {
  it("devolve os n meses terminando no atual, do mais antigo ao mais novo", () => {
    expect(mesesDaSerie(10, 2026, 3)).toEqual([
      { mes: 8, ano: 2026 },
      { mes: 9, ano: 2026 },
      { mes: 10, ano: 2026 },
    ]);
  });

  it("atravessa a virada de ano", () => {
    expect(mesesDaSerie(2, 2026, 4)).toEqual([
      { mes: 11, ano: 2025 },
      { mes: 12, ano: 2025 },
      { mes: 1, ano: 2026 },
      { mes: 2, ano: 2026 },
    ]);
  });
});

const L = (data: string, valor: number, categoria_id = "c1", tipo: "Despesa" | "Receita" = "Despesa", descricao = "x") => ({
  data,
  valor,
  categoria_id,
  tipo,
  descricao,
});

describe("serieMensal", () => {
  const l = (data: string, valor: number, tipo = "Despesa") => ({ data, valor, tipo });

  it("soma despesas e receitas por mês, do mais antigo ao mais novo", () => {
    const s = serieMensal(
      [l("2026-08-10", 100), l("2026-09-02", 50), l("2026-09-20", 25), l("2026-09-30", 3000, "Receita"), l("2026-10-01", 80)],
      10,
      2026,
      3,
    );
    expect(s).toEqual([
      { mes: 8, ano: 2026, despesa: 100, receita: 0 },
      { mes: 9, ano: 2026, despesa: 75, receita: 3000 },
      { mes: 10, ano: 2026, despesa: 80, receita: 0 },
    ]);
  });

  it("ignora o que está fora da janela e tudo que não é receita conta como despesa", () => {
    const s = serieMensal([l("2026-01-05", 999), l("2026-10-05", 10, "Investimento")], 10, 2026, 2);
    expect(s).toEqual([
      { mes: 9, ano: 2026, despesa: 0, receita: 0 },
      { mes: 10, ano: 2026, despesa: 10, receita: 0 },
    ]);
  });

  it("sem lançamentos devolve os meses zerados", () => {
    expect(serieMensal([], 2, 2026, 2)).toEqual([
      { mes: 1, ano: 2026, despesa: 0, receita: 0 },
      { mes: 2, ano: 2026, despesa: 0, receita: 0 },
    ]);
  });
});

describe("serieDaCategoria", () => {
  const lancamentos = [
    L("2026-08-05", 300, "luz"),
    L("2026-08-20", 900, "mercado"), // outra categoria: fica de fora
    L("2026-10-05", 360, "luz"),
    L("2026-10-06", 50, "luz", "Receita"), // receita na categoria (ex.: estorno, resgate) não é gasto
    L("2026-01-05", 999, "luz"), // fora da janela
  ];

  it("soma só a categoria pedida, mês a mês, e mês sem gasto fica 0", () => {
    const { serie } = serieDaCategoria(lancamentos, "luz", 10, 2026, 3);
    expect(serie).toEqual([
      { mes: 8, ano: 2026, despesa: 300, receita: 0 },
      { mes: 9, ano: 2026, despesa: 0, receita: 0 },
      { mes: 10, ano: 2026, despesa: 360, receita: 0 },
    ]);
  });

  it("a média é a dos n meses mostrados, contando os meses sem gasto", () => {
    expect(serieDaCategoria(lancamentos, "luz", 10, 2026, 3).media).toBeCloseTo(220, 5);
    expect(serieDaCategoria(lancamentos, "luz", 10, 2026).serie).toHaveLength(6);
    expect(serieDaCategoria(lancamentos, "luz", 10, 2026).media).toBeCloseTo(110, 5);
  });

  it("categoria sem gasto na janela: tudo zero e média zero", () => {
    const r = serieDaCategoria(lancamentos, "agua", 10, 2026);
    expect(r.serie.every((m) => m.despesa === 0)).toBe(true);
    expect(r.media).toBe(0);
  });
});

describe("analisar", () => {
  const lancamentos = [
    L("2026-10-01", 100, "c1"),
    L("2026-10-15", 300, "c2"),
    L("2026-10-20", 50, "c1"),
    L("2026-10-25", 1000, "c9", "Receita"),
    L("2026-09-10", 400, "c1"),
    L("2026-09-12", 200, "c2", "Despesa"),
    L("2026-05-01", 999, "c1"), // maio é o 1º mês da janela de 6 meses que termina em outubro
  ];

  it("soma despesas e receitas do mês e do anterior", () => {
    const r = analisar(lancamentos, 10, 2026);
    expect(r.atual).toEqual({ despesa: 450, receita: 1000 });
    expect(r.anterior).toEqual({ despesa: 600, receita: 0 });
  });

  it("variação da despesa sobre o mês anterior, em %", () => {
    expect(analisar(lancamentos, 10, 2026).variacaoDespesaPct).toBeCloseTo(-25, 5);
  });

  it("sem gasto no mês anterior não há variação para mostrar", () => {
    expect(analisar([L("2026-10-01", 10)], 10, 2026).variacaoDespesaPct).toBeNull();
  });

  it("sem gasto lançado no mês não vira '100% a menos'", () => {
    expect(analisar([L("2026-09-10", 400)], 10, 2026).variacaoDespesaPct).toBeNull();
    expect(analisar([L("2026-09-02", 100), L("2026-10-25", 900)], 10, 2026, 13).variacaoDespesaPct).toBeNull();
  });

  it("agrupa por categoria, do maior para o menor, com a parte de cada uma", () => {
    const { porCategoria } = analisar(lancamentos, 10, 2026);
    expect(porCategoria.map((c) => [c.categoria_id, c.valor])).toEqual([
      ["c2", 300],
      ["c1", 150],
    ]);
    expect(porCategoria[0].pct).toBeCloseTo((300 / 450) * 100, 5);
  });

  it("a série tem 6 meses e conta cada lançamento no seu mês", () => {
    const { serie } = analisar(lancamentos, 10, 2026);
    expect(serie).toHaveLength(6);
    expect(serie.map((s) => `${s.mes}/${s.ano}`)).toEqual(["5/2026", "6/2026", "7/2026", "8/2026", "9/2026", "10/2026"]);
    expect(serie[0].despesa).toBe(999);
    expect(serie[4]).toMatchObject({ despesa: 600, receita: 0 });
    expect(serie[5]).toMatchObject({ despesa: 450, receita: 1000 });
  });

  it("maiores gastos do mês, no máximo 5, do maior para o menor, sem receitas", () => {
    const muitos = Array.from({ length: 8 }, (_, i) => L("2026-10-02", (i + 1) * 10, "c1", "Despesa", `g${i}`));
    const { maiores } = analisar([...muitos, L("2026-10-03", 5000, "c9", "Receita")], 10, 2026);
    expect(maiores.map((m) => m.valor)).toEqual([80, 70, 60, 50, 40]);
  });

  it("sem lançamentos tudo é zero e vazio", () => {
    const r = analisar([], 10, 2026);
    expect(r.atual).toEqual({ despesa: 0, receita: 0 });
    expect(r.porCategoria).toEqual([]);
    expect(r.maiores).toEqual([]);
    expect(r.serie.every((s) => s.despesa === 0 && s.receita === 0)).toBe(true);
  });
});

describe("analisar: mês em andamento compara no mesmo período", () => {
  const lancamentos = [
    L("2026-09-02", 100), // dentro dos 9 primeiros dias
    L("2026-09-09", 200), // dia 9: ainda entra
    L("2026-09-10", 700), // depois do dia 9: fica de fora da comparação
    L("2026-10-03", 150),
    L("2026-10-25", 900), // lançamento futuro dentro de outubro: fora da comparação até o dia 9
  ];

  it("sem dia limite compara o mês inteiro", () => {
    const r = analisar(lancamentos, 10, 2026);
    expect(r.comparavel).toEqual({ atual: 1050, anterior: 1000, ateDia: null });
  });

  it("com dia limite só conta até aquele dia nos dois meses", () => {
    const r = analisar(lancamentos, 10, 2026, 9);
    expect(r.comparavel).toEqual({ atual: 150, anterior: 300, ateDia: 9 });
    expect(r.variacaoDespesaPct).toBeCloseTo(-50, 5);
  });

  it("o total do mês continua sendo o do mês inteiro", () => {
    expect(analisar(lancamentos, 10, 2026, 9).atual.despesa).toBe(1050);
  });
});

describe("filtrarPorVisao e resumirJornadaMes", () => {
  const itens = [
    { data: "2026-10-05", valor: 200, tipo: "Despesa", categoria_id: "agua", descricao: "Conta de água", resp_type: "casal", split_pct: 60 },
    { data: "2026-10-10", valor: 150, tipo: "Despesa", categoria_id: "rest", descricao: "Jantar com amigos", resp_type: "member", resp_member_id: "m1" },
    { data: "2026-10-12", valor: 800, tipo: "Despesa", categoria_id: "merc", descricao: "Supermercado", resp_type: "casal", split_pct: 50 },
    { data: "2026-10-15", valor: 1200, tipo: "Despesa", categoria_id: "viag", descricao: "Passagens viagem", resp_type: "casal", projeto_id: "p1" },
  ];

  it("visão 'casa' isola somente o rateio compartilhado (sem jantar com amigos)", () => {
    const casa = filtrarPorVisao(itens, "casa", { memberId: "m1", primeiroMemberId: "m1", totalMembros: 2 });
    expect(casa.map((i) => i.descricao)).toEqual(["Conta de água", "Supermercado", "Passagens viagem"]);
  });

  it("visão 'privado' mostra só gastos individuais da pessoa", () => {
    const priv = filtrarPorVisao(itens, "privado", { memberId: "m1", primeiroMemberId: "m1", totalMembros: 2 });
    expect(priv.map((i) => i.descricao)).toEqual(["Jantar com amigos"]);
  });

  it("visão 'meu' soma 100% dos individuais + apenas a cota da pessoa no rateio", () => {
    const meu = filtrarPorVisao(itens, "meu", { memberId: "m1", primeiroMemberId: "m1", totalMembros: 2 });
    // Água: 60% de 200 = 120; Jantar: 150; Supermercado: 50% de 800 = 400; Viagem: 50% de 1200 = 600
    expect(meu.map((i) => i.valor)).toEqual([120, 150, 400, 600]);
  });

  it("resumirJornadaMes separa Moradia, Mercado, Projetos/Viagens e Estilo de Vida", () => {
    const nomes = new Map([
      ["agua", "Água e Saneamento"],
      ["rest", "Restaurante"],
      ["merc", "Supermercado"],
      ["viag", "Viagem"],
    ]);
    const nivel1 = new Map([
      ["agua", "Despesa Fixa"],
      ["rest", "Despesa Variável"],
      ["merc", "Despesa Variável"],
      ["viag", "Despesa Variável"],
    ]);
    const frentes = resumirJornadaMes(itens, nomes, nivel1);
    expect(frentes.map((f) => [f.id, f.valor])).toEqual([
      ["moradia", 200],
      ["mercado", 800],
      ["projetos", 1200],
      ["estilo", 150],
    ]);
  });
});

describe("historicoTresBaldesAnual", () => {
  const lancamentos = [
    { data: "2026-09-01", valor: 10000, tipo: "Receita", categoria_id: "sal", descricao: "Salário" },
    { data: "2026-09-05", valor: 3000, tipo: "Despesa", categoria_id: "alug", descricao: "Aluguel moradia", recorrente_id: "rec1" },
    { data: "2026-09-10", valor: 2000, tipo: "Despesa", categoria_id: "proj", descricao: "Aporte Casamento", projeto_id: "p1" },
    { data: "2026-09-15", valor: 2500, tipo: "Despesa", categoria_id: "var", descricao: "Compras e Lazer" },

    { data: "2026-10-01", valor: 10000, tipo: "Receita", categoria_id: "sal", descricao: "Salário" },
    { data: "2026-10-05", valor: 3000, tipo: "Despesa", categoria_id: "alug", descricao: "Aluguel moradia", recorrente_id: "rec1" },
    { data: "2026-10-10", valor: 2000, tipo: "Despesa", categoria_id: "proj", descricao: "Aporte Casamento", projeto_id: "p1" },
    { data: "2026-10-15", valor: 2000, tipo: "Despesa", categoria_id: "var", descricao: "Compras e Lazer" },
  ];

  it("calcula divisão dos 3 baldes (Fixos, Futuro, Flex) e taxa de poupança", () => {
    const res = historicoTresBaldesAnual(lancamentos, 10, 2026, 2);
    expect(res.meses).toHaveLength(2);

    const set26 = res.meses[0];
    expect(set26.receita).toBe(10000);
    expect(set26.fixos).toBe(3000);
    expect(set26.futuro).toBe(2000);
    expect(set26.flex).toBe(2500);
    expect(set26.totalDespesas).toBe(7500);
    expect(set26.sobra).toBe(2500);
    expect(set26.pctFixos).toBe(30);
    expect(set26.pctFuturo).toBe(20);
    expect(set26.pctFlex).toBe(25);
    expect(set26.taxaPoupancaPct).toBe(25);

    const out26 = res.meses[1];
    expect(out26.totalDespesas).toBe(7000);
    expect(out26.sobra).toBe(3000);
    expect(out26.taxaPoupancaPct).toBe(30);

    expect(res.totalReceitaAno).toBe(20000);
    expect(res.totalDespesasAno).toBe(14500);
    expect(res.totalPoupadoAno).toBe(5500);
    expect(res.mediaTaxaPoupanca).toBe(27.5);
  });

  it("não transforma falta de receita lançada em poupança negativa", () => {
    const soDespesas = [
      { data: "2026-09-05", valor: 3000, tipo: "Despesa", categoria_id: "alug", descricao: "Aluguel moradia" },
      { data: "2026-10-05", valor: 2500, tipo: "Despesa", categoria_id: "var", descricao: "Mercado" },
    ];
    const res = historicoTresBaldesAnual(soDespesas, 10, 2026, 2);
    expect(res.totalReceitaAno).toBe(0);
    expect(res.totalDespesasAno).toBe(5500);
    expect(res.totalPoupadoAno).toBe(0);
    expect(res.mediaTaxaPoupanca).toBe(0);
  });
});

describe("porOnde (gasto de uma categoria no mês, por local)", () => {
  const D = "cat-delivery";
  const l = (valor: number, fornecedor: string | null, extra: Record<string, unknown> = {}) => ({
    data: "2026-12-05",
    valor,
    tipo: "Despesa",
    categoria_id: D,
    fornecedor,
    ...extra,
  });

  it("agrupa grafias iguais, ordena pelo valor e põe o que não tem local numa linha própria", () => {
    const r = porOnde(
      [
        l(30.1, "iFood"),
        l(20.2, "ifood "),
        l(45, "Rappi"),
        l(12.35, null),
        l(7.65, "  "),
        l(99, "iFood", { categoria_id: "outra" }),
        l(99, "iFood", { data: "2026-11-30" }),
        l(99, "iFood", { tipo: "Receita" }),
      ],
      D,
      12,
      2026,
    );
    expect(r.lugares).toEqual([
      { nome: "iFood", valor: 50.3 },
      { nome: "Rappi", valor: 45 },
    ]);
    expect(r.outros).toBeNull();
    expect(r.semLocal).toBe(20);
    expect(r.total).toBe(115.3);
  });

  it("as linhas somam o total da categoria em centavos, mesmo com valores quebrados e mais de 5 lugares", () => {
    const linhas = [
      ...Array.from({ length: 7 }, (_, i) => l(0.1 + i * 0.01, `Lugar ${i + 1}`)),
      l(0.07, null),
      l(1 / 3, "Lugar 1"),
    ];
    const r = porOnde(linhas, D, 12, 2026);
    expect(r.lugares).toHaveLength(5);
    expect(r.outros?.n).toBe(2);
    const centavos = (v: number) => Math.round(v * 100);
    const soma = r.lugares.reduce((s, x) => s + centavos(x.valor), 0) + centavos(r.outros!.valor) + centavos(r.semLocal);
    expect(soma).toBe(centavos(r.total));
    expect(centavos(r.total)).toBe(linhas.reduce((s, x) => s + centavos(x.valor), 0));
  });

  it("categoria sem nenhum local informado: tudo em semLocal, nenhum lugar", () => {
    const r = porOnde([l(10, null), l(5, "")], D, 12, 2026);
    expect(r).toEqual({ lugares: [], outros: null, semLocal: 15, total: 15 });
  });
});
