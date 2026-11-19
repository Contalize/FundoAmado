import { describe, expect, it } from "vitest";
import {
  ANTECEDENCIA_DIAS,
  detectarFixosSugeridos,
  deveLancarSozinho,
  escolherFixosParaLancar,
  fixoEhDoUsuario,
  fixosJaCobertos,
  janelaDoHistorico,
  pedeConferencia,
  valorDoProximo,
  valoresAnteriores,
  vencimentoDoFixo,
  vencimentoNaJanela,
} from "./fixos";

describe("vencimentoDoFixo", () => {
  it("dia 31 em mês curto vira o último dia", () => {
    expect(vencimentoDoFixo(31, 4, 2026)).toBe("2026-04-30");
    expect(vencimentoDoFixo(31, 2, 2026)).toBe("2026-02-28");
    expect(vencimentoDoFixo(30, 2, 2028)).toBe("2028-02-29"); // bissexto
    expect(vencimentoDoFixo(5, 10, 2026)).toBe("2026-10-05");
  });
});

describe("deveLancarSozinho — fixo comum", () => {
  const base = { formaNome: "Boleto", vencimento: "2026-10-20" };

  it("entra a 7 dias do vencimento, até o dia dele", () => {
    expect(ANTECEDENCIA_DIAS).toBe(7);
    expect(deveLancarSozinho({ ...base, hoje: "2026-10-12" })).toBe(false); // 8 dias antes
    expect(deveLancarSozinho({ ...base, hoje: "2026-10-13" })).toBe(true); // 7 dias antes
    expect(deveLancarSozinho({ ...base, hoje: "2026-10-20" })).toBe(true); // no dia
  });

  it("passou do vencimento: não entra sozinho (o app não sabe se foi pago)", () => {
    expect(deveLancarSozinho({ ...base, hoje: "2026-10-21" })).toBe(false);
  });

  it("atravessa a virada de mês na janela", () => {
    expect(deveLancarSozinho({ formaNome: "Pix", vencimento: "2026-11-03", hoje: "2026-10-27" })).toBe(true);
    expect(deveLancarSozinho({ formaNome: "Pix", vencimento: "2026-11-03", hoje: "2026-10-26" })).toBe(false);
  });
});

describe("deveLancarSozinho — débito automático e Pix Automático", () => {
  it.each(["Débito Automático", "Pix Automático"])(
    "%s: só a partir do vencimento (entra como Pago), nunca antes",
    (formaNome) => {
      const base = { formaNome, vencimento: "2026-10-20" };
      expect(deveLancarSozinho({ ...base, hoje: "2026-10-19" })).toBe(false);
      expect(deveLancarSozinho({ ...base, hoje: "2026-10-20" })).toBe(true);
      expect(deveLancarSozinho({ ...base, hoje: "2026-10-28" })).toBe(true);
    },
  );
});

describe("fixoEhDoUsuario", () => {
  it("casal vale para todos; individual só para o dono", () => {
    expect(fixoEhDoUsuario({ resp_type: "casal", resp_member_id: null }, "m1")).toBe(true);
    expect(fixoEhDoUsuario({ resp_type: "member", resp_member_id: "m1" }, "m1")).toBe(true);
    expect(fixoEhDoUsuario({ resp_type: "member", resp_member_id: "m2" }, "m1")).toBe(false);
  });
});

describe("fixosJaCobertos", () => {
  const fixos = [
    { id: "cond", descricao: "Condomínio", categoria_id: "c-cond", valor: 428.85 },
    { id: "luz", descricao: "Energia elétrica", categoria_id: "c-luz", valor: 95 },
    { id: "net", descricao: "Internet + TV", categoria_id: "c-net", valor: 139.9 },
  ];

  it("lançamento do próprio fixo (recorrente_id)", () => {
    const r = fixosJaCobertos(fixos, [{ recorrente_id: "luz", descricao: "qualquer", categoria_id: "x", valor: 1 }]);
    expect([...r]).toEqual(["luz"]);
  });

  it("lançado à mão com a mesma descrição (acento e caixa não contam), mesmo com valor diferente", () => {
    const r = fixosJaCobertos(fixos, [
      { recorrente_id: null, descricao: "condominio", categoria_id: "outra", valor: 430 },
    ]);
    expect([...r]).toEqual(["cond"]);
  });

  it("lançado à mão na mesma categoria e valor, com outro nome", () => {
    const r = fixosJaCobertos(fixos, [
      { recorrente_id: null, descricao: "Conta de luz de outubro", categoria_id: "c-luz", valor: 95.0 },
    ]);
    expect([...r]).toEqual(["luz"]);
  });

  it("mesma categoria com valor diferente e outro nome não cobre", () => {
    const r = fixosJaCobertos(fixos, [
      { recorrente_id: null, descricao: "Reparo", categoria_id: "c-luz", valor: 180 },
    ]);
    expect(r.size).toBe(0);
  });

  it("um lançamento de OUTRO fixo (recorrente_id) não cobre por heurística", () => {
    const r = fixosJaCobertos(fixos, [
      { recorrente_id: "cond", descricao: "Energia elétrica", categoria_id: "c-luz", valor: 95 },
    ]);
    expect([...r]).toEqual(["cond"]);
  });
});

describe("escolherFixosParaLancar", () => {
  const f = (id: string, dia: number, forma: string | null, resp: "casal" | "member" = "casal", dono: string | null = null) => ({
    id,
    dia_vencimento: dia,
    resp_type: resp,
    resp_member_id: dono,
    formas_pagamento: forma ? { nome: forma } : null,
  });
  const fixos = [
    f("a", 15, "Boleto"),
    f("b", 15, "Boleto"),
    f("c", 15, "Boleto"),
    f("d", 28, "Boleto"), // fora da janela
    f("e", 10, "Débito Automático"),
    f("f", 12, null), // sem forma: tratado como comum
    f("g", 15, "Boleto", "member", "m2"), // individual de outra pessoa
    f("h", 15, "Boleto", "member", "m1"), // individual do usuário
  ];

  const nenhum = () => new Set<string>();

  it("exclui lançados, pulados, fora da janela e individual de outra pessoa", () => {
    const r = escolherFixosParaLancar({
      fixos,
      jaLancados: () => new Set(["a"]),
      pulados: () => new Set(["b"]),
      hoje: "2026-10-13",
      memberId: "m1",
    });
    // c: janela aberta · d: cedo · e: débito automático já vencido · f: venceu ontem · g: de outra pessoa · h: do usuário
    expect(r.map((x) => x.fixo.id)).toEqual(["c", "e", "h"]);
    expect(r.map((x) => x.vencimento)).toEqual(["2026-10-15", "2026-10-10", "2026-10-15"]);
  });

  it("nada a fazer sem fixos", () => {
    expect(escolherFixosParaLancar({ fixos: [], jaLancados: nenhum, pulados: nenhum, hoje: "2026-10-13", memberId: "m1" })).toEqual(
      [],
    );
  });

  // LOG-04: a janela de 7 dias atravessa a virada do mês; antes só o vencimento do mês corrente era olhado.
  const lanca = (dia: number, hoje: string) =>
    escolherFixosParaLancar({ fixos: [f("x", dia, "Boleto")], jaLancados: nenhum, pulados: nenhum, hoje, memberId: "m1" });

  it("fixo do dia 1 entra no fim do mês anterior, já com o vencimento do mês seguinte", () => {
    expect(lanca(1, "2026-10-24")).toEqual([]);
    expect(lanca(1, "2026-10-25")).toEqual([{ fixo: expect.objectContaining({ id: "x" }), vencimento: "2026-11-01" }]);
    expect(lanca(1, "2026-11-25").map((x) => x.vencimento)).toEqual(["2026-12-01"]);
    expect(lanca(1, "2026-12-01").map((x) => x.vencimento)).toEqual(["2026-12-01"]);
  });

  it("fixo do dia 3 entra em 27/11 (vencimento 03/12), e não antes de 26/11", () => {
    expect(lanca(3, "2026-11-25")).toEqual([]);
    expect(lanca(3, "2026-11-27").map((x) => x.vencimento)).toEqual(["2026-12-03"]);
    expect(lanca(3, "2026-12-03").map((x) => x.vencimento)).toEqual(["2026-12-03"]);
    expect(lanca(3, "2026-12-31").map((x) => x.vencimento)).toEqual(["2027-01-03"]);
  });

  it("cobertos e pulados valem para o mês do vencimento escolhido, não para o mês de hoje", () => {
    const pedidos: string[] = [];
    const r = escolherFixosParaLancar({
      fixos: [f("x", 3, "Boleto"), f("y", 3, "Boleto")],
      jaLancados: (m) => (pedidos.push(m), new Set(m === "2026-12" ? ["x"] : [])),
      pulados: (m) => new Set(m === "2026-11" ? ["y"] : []),
      hoje: "2026-11-27",
      memberId: "m1",
    });
    expect(pedidos).toEqual(["2026-12", "2026-12"]);
    expect(r.map((x) => x.fixo.id)).toEqual(["y"]);
  });
});

describe("vencimentoNaJanela", () => {
  it("o vencimento deste mês ou o do seguinte, nunca os dois", () => {
    expect(vencimentoNaJanela(15, "Boleto", "2026-11-10")).toBe("2026-11-15");
    expect(vencimentoNaJanela(2, "Boleto", "2026-11-26")).toBe("2026-12-02");
    expect(vencimentoNaJanela(20, "Boleto", "2026-11-10")).toBeNull();
    // débito automático: só depois do vencimento, então nunca o do mês seguinte
    expect(vencimentoNaJanela(1, "Débito Automático", "2026-11-28")).toBe("2026-11-01");
    expect(vencimentoNaJanela(31, "Boleto", "2027-02-25")).toBe("2027-02-28");
  });
});

describe("valorDoProximo (água, luz: valor que varia)", () => {
  it("nunca variou: entra o valor do cadastro, sem aviso", () => {
    expect(valorDoProximo(1500, [1500, 1500, 1500])).toEqual({ valor: 1500, conferir: false });
  });

  it("variou: entra o valor do lançamento mais recente e pede conferência", () => {
    expect(valorDoProximo(80, [95.37, 87.1, 80])).toEqual({ valor: 95.37, conferir: true });
    expect(valorDoProximo(80, [80, 95.37])).toEqual({ valor: 80, conferir: true }); // voltou a 80, mas varia
  });

  it("reajuste no cadastro com histórico estável: vale o cadastro", () => {
    expect(valorDoProximo(1650, [1500, 1500, 1500])).toEqual({ valor: 1650, conferir: false });
  });

  it("sem histórico (ou um lançamento só): entra o valor do cadastro", () => {
    expect(valorDoProximo(80, [])).toEqual({ valor: 80, conferir: false });
    expect(valorDoProximo(80, [95])).toEqual({ valor: 80, conferir: false });
  });

  it("compara em centavos: erro de ponto flutuante não é variação", () => {
    expect(valorDoProximo(0.3, [0.1 + 0.2, 0.3])).toEqual({ valor: 0.3, conferir: false });
  });
});

describe("histórico do fixo e o aviso na exibição", () => {
  const h = (recorrente_id: string | null, data: string, valor: number) => ({ recorrente_id, data, valor });
  const historico = [
    h("agua", "2026-07-10", 80),
    h("agua", "2026-09-10", 95.37),
    h("agua", "2026-08-10", 87.1),
    h("agua", "2026-06-10", 70), // fora da janela de outubro
    h("luz", "2026-09-10", 200),
    h(null, "2026-09-10", 50),
  ];

  it("janela: os 3 meses antes do mês do lançamento, atravessando o ano", () => {
    expect(janelaDoHistorico("2026-10-15")).toEqual({ desde: "2026-07-01", ate: "2026-10-01" });
    expect(janelaDoHistorico("2027-01-05")).toEqual({ desde: "2026-10-01", ate: "2027-01-01" });
  });

  it("valores do fixo na janela, do mais novo para o mais antigo", () => {
    expect(valoresAnteriores(historico, "agua", "2026-10-10")).toEqual([95.37, 87.1, 80]);
    expect(valoresAnteriores([...historico, h("agua", "2026-10-10", 101)], "agua", "2026-10-10")).toEqual([95.37, 87.1, 80]);
  });

  it("pede conferência o que entrou com o valor do último mês e ainda está com ele", () => {
    expect(pedeConferencia(h("agua", "2026-10-10", 95.37), historico)).toBe(true);
    expect(pedeConferencia(h("agua", "2026-10-10", 101.2), historico)).toBe(false); // já corrigido pela conta
    expect(pedeConferencia(h("luz", "2026-10-10", 200), historico)).toBe(false); // nunca variou
    expect(pedeConferencia(h(null, "2026-10-10", 95.37), historico)).toBe(false); // não veio de fixo
  });
});

describe("detectarFixosSugeridos", () => {
  const lanc = (
    data: string,
    descricao: string,
    valor: number,
    recorrente_id: string | null = null,
    resp_type: "casal" | "member" = "casal",
    resp_member_id: string | null = null,
  ) => ({
    data,
    descricao,
    valor,
    categoria_id: "c-assin",
    forma_pagamento_id: "f-cred",
    resp_type,
    resp_member_id,
    recorrente_id,
  });

  it("sugere despesa manual que se repetiu em 3+ meses distintos, com dados do mais recente", () => {
    const historico = [
      lanc("2026-08-14", "netflix", 44.9),
      lanc("2026-09-15", "Netflix", 44.9),
      lanc("2026-10-16", "Netflix", 55.9),
      lanc("2026-08-05", "Spotify", 21.9, null, "member", "m1"),
      lanc("2026-09-05", "Spotify", 21.9, null, "member", "m1"),
      lanc("2026-10-05", "Spotify", 21.9, null, "member", "m1"),
    ];
    expect(detectarFixosSugeridos(historico, [])).toEqual([
      {
        descricao: "Netflix",
        valor: 55.9,
        diaVencimento: 16,
        categoria_id: "c-assin",
        forma_pagamento_id: "f-cred",
        resp_type: "casal",
        resp_member_id: null,
      },
      {
        descricao: "Spotify",
        valor: 21.9,
        diaVencimento: 5,
        categoria_id: "c-assin",
        forma_pagamento_id: "f-cred",
        resp_type: "member",
        resp_member_id: "m1",
      },
    ]);
  });

  it("ignora o que já é fixo, o que tem recorrente_id e o que repetiu no mesmo mês sem fechar 3 meses", () => {
    const historico = [
      // 3 lançamentos, mas só em 2 meses (outubro e setembro)
      lanc("2026-10-20", "Padaria", 30),
      lanc("2026-10-10", "Padaria", 25),
      lanc("2026-09-10", "Padaria", 28),
      // 3 meses, mas já existe em fixosAtuais
      lanc("2026-10-10", "Condomínio", 500),
      lanc("2026-09-10", "Condominio", 500),
      lanc("2026-08-10", "Condomínio", 500),
      // 3 meses, mas veio de recorrente_id
      lanc("2026-10-08", "Internet", 120, "rec-1"),
      lanc("2026-09-08", "Internet", 120, "rec-1"),
      lanc("2026-08-08", "Internet", 120, "rec-1"),
    ];
    expect(detectarFixosSugeridos(historico, [{ descricao: "condominio" }])).toEqual([]);
  });
});
