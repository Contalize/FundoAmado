import { describe, expect, it } from "vitest";
import { agruparPorFaixa, diaDeCaixa, fixosPrevistos, fluxoProjetado, primeiroDiaNegativo, type MovimentoPrevisto } from "./fluxo";

const dia = (x: { d: string }) => x.d;
const valor = (x: { v: number }) => x.v;
const HOJE = "2026-11-17";

describe("diaDeCaixa", () => {
  it("usa o vencimento e, sem ele, a data do lançamento", () => {
    expect(diaDeCaixa({ data: "2026-11-01", data_pagamento: "2026-11-20" })).toBe("2026-11-20");
    expect(diaDeCaixa({ data: "2026-11-01", data_pagamento: null })).toBe("2026-11-01");
  });
});

describe("agruparPorFaixa", () => {
  it("separa vencidas, hoje, até 7 dias e até 30 dias, e ignora o que passa de 30", () => {
    const faixas = agruparPorFaixa(
      [
        { d: "2026-11-16", v: 10 }, // ontem: vencida
        { d: HOJE, v: 20 },
        { d: "2026-11-24", v: 30 }, // hoje + 7: ainda é "7 dias"
        { d: "2026-11-25", v: 40 }, // hoje + 8
        { d: "2026-12-17", v: 50 }, // hoje + 30: ainda entra
        { d: "2026-12-18", v: 60 }, // hoje + 31: fora
      ],
      HOJE,
      dia,
      valor,
    );
    expect(faixas.map((f) => [f.id, f.itens.length, f.total])).toEqual([
      ["vencidas", 1, 10],
      ["hoje", 1, 20],
      ["7dias", 1, 30],
      ["30dias", 2, 90],
    ]);
  });

  it("ordena cada faixa pelo dia e soma centavos sem erro de ponto flutuante", () => {
    const [vencidas] = agruparPorFaixa(
      [
        { d: "2026-11-10", v: 0.2 },
        { d: "2026-11-05", v: 0.1 },
      ],
      HOJE,
      dia,
      valor,
    );
    expect(vencidas.itens.map((x) => x.d)).toEqual(["2026-11-05", "2026-11-10"]);
    expect(vencidas.total).toBe(0.3);
  });

  it("sem itens devolve as quatro faixas vazias", () => {
    const faixas = agruparPorFaixa<{ d: string; v: number }>([], HOJE, dia, valor);
    expect(faixas).toHaveLength(4);
    expect(faixas.every((f) => f.itens.length === 0 && f.total === 0)).toBe(true);
  });
});

const mov = (dia: string, valor: number, rotulo = "x"): MovimentoPrevisto => ({ dia, valor, rotulo, origem: "lancamento" });

describe("fluxoProjetado", () => {
  it("anda dia a dia a partir do saldo de hoje, só nos dias com movimento", () => {
    const fluxo = fluxoProjetado([mov("2026-11-20", -300), mov("2026-11-20", 100), mov("2026-11-25", 1000)], 500, HOJE, 30);
    expect(fluxo.map((d) => [d.dia, d.entradas, d.saidas, d.saldo])).toEqual([
      ["2026-11-20", 100, 300, 300],
      ["2026-11-25", 1000, 0, 1300],
    ]);
  });

  it("o atrasado cai em hoje e o que passa da janela fica de fora", () => {
    const fluxo = fluxoProjetado([mov("2026-11-01", -50), mov("2027-03-01", -999)], 100, HOJE, 30);
    expect(fluxo).toHaveLength(1);
    expect(fluxo[0].dia).toBe(HOJE);
    expect(fluxo[0].saldo).toBe(50);
  });

  it("sem saldo de partida o saldo é null, mas o acumulado continua", () => {
    const [dia] = fluxoProjetado([mov("2026-11-20", -80)], null, HOJE, 30);
    expect(dia.saldo).toBeNull();
    expect(dia.acumulado).toBe(-80);
  });

  it("soma em centavos: 0,10 + 0,20 saindo não gera saldo negativo falso", () => {
    const fluxo = fluxoProjetado([mov("2026-11-20", -0.1), mov("2026-11-20", -0.2)], 0.3, HOJE, 30);
    expect(fluxo[0].saldo).toBe(0);
    expect(primeiroDiaNegativo(fluxo)).toBeUndefined();
  });
});

describe("primeiroDiaNegativo", () => {
  it("acha o primeiro dia em que o saldo termina abaixo de zero", () => {
    const fluxo = fluxoProjetado([mov("2026-11-20", -300), mov("2026-11-22", -300), mov("2026-11-28", 900)], 400, HOJE, 30);
    expect(primeiroDiaNegativo(fluxo)?.dia).toBe("2026-11-22");
  });
});

describe("fixosPrevistos", () => {
  const fixos = [
    { id: "a", descricao: "Aluguel", valor: 1500, dia_vencimento: 5 },
    { id: "b", descricao: "Luz", valor: 200, dia_vencimento: 20 },
  ];

  it("projeta cada fixo no vencimento que cai na janela, atravessando o mês", () => {
    const r = fixosPrevistos(fixos, () => false, HOJE, "2026-12-17");
    expect(r.map((m) => [m.dia, m.rotulo, m.valor])).toEqual([
      ["2026-11-05", "Aluguel", -1500], // venceu e não foi lançado: ainda vai sair
      ["2026-11-20", "Luz", -200],
      ["2026-12-05", "Aluguel", -1500],
    ]);
  });

  it("o fixo do mês que já venceu e não foi lançado cai em hoje no fluxo, como a tela diz (NAV-05)", () => {
    const fluxo = fluxoProjetado(fixosPrevistos(fixos, () => false, HOJE, "2026-11-30"), 1000, HOJE, 13);
    expect(fluxo[0]).toMatchObject({ dia: HOJE, saidas: 1500, saldo: -500 });
  });

  it("não projeta o fixo já coberto ou pulado naquele mês", () => {
    const r = fixosPrevistos(fixos, (id, comp) => id === "b" && comp === "2026-11", HOJE, "2026-12-31");
    expect(r.map((m) => m.dia)).toEqual(["2026-11-05", "2026-12-05", "2026-12-20"]);
  });
});

describe("fixosPrevistos como receita", () => {
  it("com entrada=true o valor entra (positivo) e a origem é receita", () => {
    const r = fixosPrevistos([{ id: "s", descricao: "Salário", valor: 5000, dia_vencimento: 5 }], () => false, HOJE, "2026-12-17", true);
    expect(r.map((m) => [m.dia, m.valor, m.origem])).toEqual([
      ["2026-11-05", 5000, "receita"],
      ["2026-12-05", 5000, "receita"],
    ]);
  });
});
