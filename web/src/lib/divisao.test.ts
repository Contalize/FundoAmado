import { describe, expect, it } from "vitest";
import {
  calcularDivisao,
  fracaoDaParte,
  gastosSeusComCaraDeCasal,
  sugerirAcertosGrupo,
  type AcertoDivisao,
  type DespesaDivisao,
  type MembroDivisao,
} from "./divisao";

const afonso: MembroDivisao = { id: "a", nome: "Afonso", partePct: null };
const mariana: MembroDivisao = { id: "m", nome: "Mariana", partePct: null };
const nivel1 = new Map([
  ["agua", "Despesa Fixa"],
  ["luz", "Despesa Fixa"],
  ["mercado", "Despesa Variável"],
  ["acoes", "Investimento"],
]);

let seq = 0;
function despesa(valor: number, pago_por: string | null, extra: Partial<DespesaDivisao> = {}): DespesaDivisao {
  return {
    id: `d${++seq}`,
    data: "2026-11-10",
    descricao: "Despesa",
    valor,
    categoria_id: "mercado",
    pago_por,
    resp_type: "casal",
    tipo: "Despesa",
    status_pagamento: "Pago",
    ...extra,
  };
}

function acerto(de_membro: string, para_membro: string, valor: number, data: string): AcertoDivisao {
  return { id: `ac${++seq}`, de_membro, para_membro, valor, data };
}

function calcular(args: Partial<Parameters<typeof calcularDivisao>[0]>) {
  return calcularDivisao({
    membros: [afonso, mariana],
    despesas: [],
    acertos: [],
    nivel1PorCategoria: nivel1,
    inicio: "2026-11-01",
    fimExclusivo: "2026-12-01",
    ...args,
  });
}

// Afonso pagou a água; Mariana, a luz e o mercado.
const contasDoMes = () => [
  despesa(80, "a", { categoria_id: "agua", descricao: "Conta de água" }),
  despesa(320, "m", { categoria_id: "luz", descricao: "Conta de luz" }),
  despesa(600, "m", { categoria_id: "mercado", descricao: "Mercado" }),
];

describe("calcularDivisao — regra", () => {
  it("sem parte combinada divide em partes iguais e sugere o acerto", () => {
    const r = calcular({ despesas: contasDoMes() });
    expect(r.regra).toBe("iguais");
    expect(r.partes).toEqual({ a: 50, m: 50 });
    expect(r.total).toBe(1000);
    expect(r.porMembro).toEqual([
      { id: "a", nome: "Afonso", pagou: 80, parte: 500, diferenca: -420 },
      { id: "m", nome: "Mariana", pagou: 920, parte: 500, diferenca: 420 },
    ]);
    expect(r.saldo).toEqual({ a: -420, m: 420 });
    expect(r.sugestao).toEqual({ de: "a", para: "m", valor: 420 });
    expect(r.equilibrado).toBe(false);
  });

  it("usa a parte combinada (60/40)", () => {
    const r = calcular({
      membros: [
        { ...afonso, partePct: 60 },
        { ...mariana, partePct: 40 },
      ],
      despesas: contasDoMes(),
    });
    expect(r.regra).toBe("combinada");
    expect(r.partes).toEqual({ a: 60, m: 40 });
    expect(r.porMembro.map((p) => [p.parte, p.diferenca])).toEqual([
      [600, -520],
      [400, 520],
    ]);
    expect(r.sugestao).toEqual({ de: "a", para: "m", valor: 520 });
  });

  it("volta a partes iguais quando alguém está sem parte ou a soma não dá 100", () => {
    for (const membros of [
      [{ ...afonso, partePct: 60 }, mariana],
      [
        { ...afonso, partePct: 60 },
        { ...mariana, partePct: 30 },
      ],
    ]) {
      const r = calcular({ membros, despesas: contasDoMes() });
      expect(r.regra).toBe("iguais");
      expect(r.partes).toEqual({ a: 50, m: 50 });
      expect(r.saldo).toEqual({ a: -420, m: 420 });
    }
  });
});

describe("calcularDivisao — o que entra", () => {
  it("deixa de fora conta pessoal, receita, a pagar, investimento e pagador de fora da família", () => {
    const fora = despesa(70, "x");
    const r = calcular({
      despesas: [
        despesa(100, "a"),
        despesa(200, "a", { resp_type: "member" }), // mesmo com pagador, conta pessoal nunca entra
        despesa(5000, "a", { tipo: "Receita" }),
        despesa(300, "m", { status_pagamento: "A Pagar" }),
        despesa(400, "m", { categoria_id: "acoes" }),
        fora,
      ],
    });
    expect(r.total).toBe(100);
    expect(r.saldo).toEqual({ a: 50, m: -50 });
    expect(r.semPagador).toEqual({ quantidade: 1, total: 70, ids: [fora.id] });
  });

  it("conta à parte a despesa sem pagador, só a do mês", () => {
    const semNoMes = despesa(50, null);
    const r = calcular({
      despesas: [despesa(100, "m"), semNoMes, despesa(70, null, { data: "2026-10-20" })],
    });
    expect(r.total).toBe(100);
    expect(r.semPagador).toEqual({ quantidade: 1, total: 50, ids: [semNoMes.id] });
    expect(r.saldo).toEqual({ a: -50, m: 50 });
  });

  it("por competência: mês seguinte fica fora; anterior só entra no acumulado", () => {
    const r = calcular({
      despesas: [
        despesa(200, "a", { data: "2026-10-31" }),
        despesa(100, "m", { data: "2026-11-01" }),
        despesa(1000, "m", { data: "2026-12-01" }),
      ],
    });
    expect(r.total).toBe(100);
    expect(r.porMembro.map((p) => p.diferenca)).toEqual([-50, 50]);
    // acumulado: 300 no total, 150 de cada; Afonso pagou 200, Mariana 100
    expect(r.saldo).toEqual({ a: 50, m: -50 });
    expect(r.sugestao).toEqual({ de: "m", para: "a", valor: 50 });
  });

  it("soma em centavos exatos", () => {
    const r = calcular({ despesas: [despesa(0.1, "a"), despesa(0.2, "a")] });
    expect(r.total).toBe(0.3);
    expect(r.saldo).toEqual({ a: 0.15, m: -0.15 });
  });
});

describe("calcularDivisao — acertos", () => {
  it("um acerto do valor todo zera o saldo, mas não muda o quanto cada um pagou no mês", () => {
    const pix = acerto("a", "m", 420, "2026-11-20");
    const r = calcular({ despesas: contasDoMes(), acertos: [pix] });
    expect(r.saldo).toEqual({ a: 0, m: 0 });
    expect(r.equilibrado).toBe(true);
    expect(r.sugestao).toBeNull();
    expect(r.acertosDoMes).toEqual([pix]);
    expect(r.porMembro.map((p) => p.diferenca)).toEqual([-420, 420]);
  });

  it("um acerto parcial de mês anterior abate do saldo e não aparece no mês", () => {
    const r = calcular({ despesas: contasDoMes(), acertos: [acerto("a", "m", 100, "2026-10-05")] });
    expect(r.saldo).toEqual({ a: -320, m: 320 });
    expect(r.sugestao).toEqual({ de: "a", para: "m", valor: 320 });
    expect(r.acertosDoMes).toEqual([]);
  });

  it("acerto depois do mês fica fora", () => {
    const r = calcular({ despesas: contasDoMes(), acertos: [acerto("a", "m", 420, "2026-12-01")] });
    expect(r.saldo).toEqual({ a: -420, m: 420 });
    expect(r.acertosDoMes).toEqual([]);
  });
});

describe("calcularDivisao — tamanho da família", () => {
  it("três pessoas em partes iguais: o centavo que sobra vai pelo maior resto e fecha o total, sem sugestão", () => {
    const tereza: MembroDivisao = { id: "t", nome: "Tereza", partePct: null };
    const r = calcular({ membros: [afonso, mariana, tereza], despesas: [despesa(100, "a")] });
    expect(r.partes).toEqual({ a: 33.34, m: 33.33, t: 33.33 });
    expect(r.porMembro.map((p) => p.parte)).toEqual([33.34, 33.33, 33.33]);
    expect(r.saldo).toEqual({ a: 66.66, m: -33.33, t: -33.33 });
    expect(r.sugestao).toBeNull();
    expect(r.equilibrado).toBe(false);
  });

  it("família de uma pessoa: tudo é parte dela e está equilibrado", () => {
    const r = calcular({ membros: [afonso], despesas: [despesa(300, "a"), despesa(40, "m")] });
    expect(r.partes).toEqual({ a: 100 });
    expect(r.porMembro).toEqual([{ id: "a", nome: "Afonso", pagou: 300, parte: 300, diferenca: 0 }]);
    expect(r.saldo).toEqual({ a: 0 });
    expect(r.semPagador.quantidade).toBe(1);
    expect(r.sugestao).toBeNull();
    expect(r.equilibrado).toBe(true);
  });
});

describe("calcularDivisao — leitura", () => {
  it("porCategoria vem da maior para a menor, com quanto cada um pagou", () => {
    const r = calcular({
      despesas: [...contasDoMes(), despesa(50, "a", { categoria_id: "mercado" }), despesa(10, "a", { categoria_id: null })],
    });
    expect(r.porCategoria).toEqual([
      { categoria_id: "mercado", total: 650, porMembro: { a: 50, m: 600 } },
      { categoria_id: "luz", total: 320, porMembro: { a: 0, m: 320 } },
      { categoria_id: "agua", total: 80, porMembro: { a: 80, m: 0 } },
      { categoria_id: null, total: 10, porMembro: { a: 10, m: 0 } },
    ]);
  });

  it("equilibrado só com saldo exatamente zero: um centavo já é diferença", () => {
    const zerado = calcular({ despesas: [despesa(500, "a"), despesa(500, "m")] });
    expect(zerado.equilibrado).toBe(true);
    expect(zerado.sugestao).toBeNull();

    const umCentavo = calcular({ despesas: [despesa(500, "a"), despesa(500.02, "m")] });
    expect(umCentavo.saldo).toEqual({ a: -0.01, m: 0.01 });
    expect(umCentavo.equilibrado).toBe(false);
    expect(umCentavo.sugestao).toEqual({ de: "a", para: "m", valor: 0.01 });
  });
});

describe("gastosSeusComCaraDeCasal", () => {
  const casa = new Set(["mercado", "luz"]);

  it("conta só os gastos seus em categorias onde a casa também gasta, somando em centavos", () => {
    const seus = [
      { categoria_id: "mercado", valor: 10.1 },
      { categoria_id: "mercado", valor: 20.2 },
      { categoria_id: "academia", valor: 99 },
      { categoria_id: null, valor: 5 },
    ];
    expect(gastosSeusComCaraDeCasal(seus, casa)).toEqual({ qtd: 2, total: 30.3 });
  });

  it("nada em comum: zero", () => {
    expect(gastosSeusComCaraDeCasal([{ categoria_id: "academia", valor: 50 }], casa)).toEqual({ qtd: 0, total: 0 });
    expect(gastosSeusComCaraDeCasal([], casa)).toEqual({ qtd: 0, total: 0 });
  });

  it("ignora restaurante/lazer privado com amigos mesmo se a casa já usou a categoria", () => {
    const casaComRest = new Set(["agua", "rest"]);
    const nomes = new Map([
      ["agua", "Conta de Água"],
      ["rest", "Restaurante e Bar"],
    ]);
    const seus = [
      { categoria_id: "agua", valor: 120 },
      { categoria_id: "rest", valor: 185 }, // jantar com amigos não entra no rateio
    ];
    expect(gastosSeusComCaraDeCasal(seus, casaComRest, nomes)).toEqual({ qtd: 1, total: 120 });
  });
});

describe("sugerirAcertosGrupo — casal, trisal e grupos", () => {
  it("calcula acertos mínimos para trisal (3 pessoas)", () => {
    const tereza: MembroDivisao = { id: "t", nome: "Tereza", partePct: null };
    const r = calcular({ membros: [afonso, mariana, tereza], despesas: [despesa(300, "a")] });
    const acertos = sugerirAcertosGrupo([afonso, mariana, tereza], r.saldo);
    expect(acertos).toEqual([
      { de: "m", para: "a", valor: 100 },
      { de: "t", para: "a", valor: 100 },
    ]);
  });
});

describe("fracaoDaParte (a regra da Divisão, usada pela Sobra)", () => {
  it("combinada quando todos têm parte e ela soma 100", () => {
    expect(fracaoDaParte([{ id: "a", partePct: 60 }, { id: "m", partePct: 40 }], "a")).toBe(0.6);
  });

  it("qualquer outra coisa vira partes iguais", () => {
    expect(fracaoDaParte([{ id: "a", partePct: 60 }, { id: "m", partePct: null }], "a")).toBe(0.5);
    expect(fracaoDaParte([{ id: "a", partePct: 70 }, { id: "m", partePct: 40 }], "m")).toBe(0.5);
    expect(fracaoDaParte([{ id: "a", partePct: null }, { id: "m", partePct: null }, { id: "t", partePct: null }], "t")).toBeCloseTo(1 / 3);
  });

  it("sozinho na família conta tudo", () => {
    expect(fracaoDaParte([{ id: "a", partePct: null }], "a")).toBe(1);
  });
});
