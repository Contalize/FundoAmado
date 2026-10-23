import { describe, expect, it } from "vitest";
import {
  ANTECEDENCIA_DIAS,
  deveLancarSozinho,
  escolherFixosParaLancar,
  fixoEhDoUsuario,
  fixosJaCobertos,
  vencimentoDoFixo,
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

describe("deveLancarSozinho — débito automático", () => {
  const base = { formaNome: "Débito Automático", vencimento: "2026-10-20" };

  it("só a partir do vencimento (entra como Pago), nunca antes", () => {
    expect(deveLancarSozinho({ ...base, hoje: "2026-10-19" })).toBe(false);
    expect(deveLancarSozinho({ ...base, hoje: "2026-10-20" })).toBe(true);
    expect(deveLancarSozinho({ ...base, hoje: "2026-10-28" })).toBe(true);
  });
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

  it("exclui lançados, pulados, fora da janela e individual de outra pessoa", () => {
    const r = escolherFixosParaLancar({
      fixos,
      jaLancados: new Set(["a"]),
      pulados: new Set(["b"]),
      hoje: "2026-10-13",
      memberId: "m1",
    });
    // c: janela aberta · d: cedo · e: débito automático já vencido · f: venceu ontem · g: de outra pessoa · h: do usuário
    expect(r.map((x) => x.id)).toEqual(["c", "e", "h"]);
  });

  it("nada a fazer sem fixos", () => {
    expect(
      escolherFixosParaLancar({ fixos: [], jaLancados: new Set(), pulados: new Set(), hoje: "2026-10-13", memberId: "m1" }),
    ).toEqual([]);
  });
});
