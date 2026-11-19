import { beforeEach, describe, expect, it, vi } from "vitest";
import { lerPrimeiroAcesso, perguntarDivisao } from "./primeiro-acesso";

const form = (pares: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of pares) f.append(k, v);
  return f;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-12T15:00:00Z"));
});

describe("lerPrimeiroAcesso", () => {
  it("cada momento liga os seus módulos, na ordem do menu", () => {
    const r = lerPrimeiroAcesso(form([["momento", "contas"], ["momento", "reforma"], ["data_reforma", "2027-06-30"]]), ["a"], false);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.respostas.modulos).toEqual(["planejar", "mercado", "projetos", "tarefas", "casa"]);
    expect(r.respostas.projetos).toEqual([{ modelo: "reforma", data: "2027-06-30" }]);
  });

  it("nada marcado = só as finanças", () => {
    const r = lerPrimeiroAcesso(form([]), ["a"], false);
    expect(r).toEqual({ ok: true, respostas: { modulos: [], projetos: [], partes: null, fixos: [] } });
  });

  it("momento de pet liga o módulo pets sem exigir data nem criar projeto", () => {
    const r = lerPrimeiroAcesso(form([["momento", "pets"]]), ["a"], false);
    expect(r).toEqual({ ok: true, respostas: { modulos: ["pets"], projetos: [], partes: null, fixos: [] } });
  });

  it("momento com projeto pede a data, e a data precisa ser futura", () => {
    expect(lerPrimeiroAcesso(form([["momento", "casamento"]]), ["a"], false)).toEqual({
      ok: false,
      erro: 'Falta a data em "Vamos casar": Data do casamento.',
    });
    const passada = lerPrimeiroAcesso(form([["momento", "casamento"], ["data_casamento", "2026-01-10"]]), ["a"], false);
    expect(passada).toMatchObject({ ok: false });
  });

  it("modelo que a família já tem ativo: liga os módulos sem pedir data nem criar outro projeto", () => {
    const r = lerPrimeiroAcesso(form([["momento", "casamento"]]), ["a", "b"], false, ["casamento"]);
    expect(r).toMatchObject({ ok: true, respostas: { modulos: ["planejar", "projetos", "tarefas"], projetos: [] } });
  });

  it("proporcional grava as partes; precisam somar 100%", () => {
    const ok = lerPrimeiroAcesso(form([["divisao", "proporcional"], ["parte_a", "60"], ["parte_b", "40"]]), ["a", "b"], true);
    expect(ok).toMatchObject({ ok: true, respostas: { partes: [60, 40] } });
    const errado = lerPrimeiroAcesso(form([["divisao", "proporcional"], ["parte_a", "60"], ["parte_b", "30"]]), ["a", "b"], true);
    expect(errado).toEqual({ ok: false, erro: "As partes precisam somar 100%." });
  });

  it("metade ou cada um não gravam partes (partes iguais já é o padrão da Divisão)", () => {
    for (const divisao of ["metade", "cada_um"]) {
      const r = lerPrimeiroAcesso(form([["divisao", divisao]]), ["a", "b"], true);
      expect(r).toMatchObject({ ok: true, respostas: { partes: null } });
    }
  });

  it("sem a pergunta da divisão, ignora partes enviadas", () => {
    const r = lerPrimeiroAcesso(form([["divisao", "proporcional"], ["parte_a", "60"], ["parte_b", "40"]]), ["a", "b"], false);
    expect(r).toMatchObject({ ok: true, respostas: { partes: null } });
  });

  it("fixo marcado precisa de valor; o dia vazio vira 10", () => {
    const r = lerPrimeiroAcesso(form([["fixo", "aluguel"], ["valor_aluguel", "2.500,00"], ["fixo", "luz"], ["valor_luz", "180"], ["dia_luz", "5"]]), ["a"], false);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.respostas.fixos.map((f) => [f.fixo.id, f.valor, f.dia])).toEqual([
      ["aluguel", 2500, 10],
      ["luz", 180, 5],
    ]);
    expect(lerPrimeiroAcesso(form([["fixo", "agua"]]), ["a"], false)).toEqual({ ok: false, erro: "Informe o valor de Água." });
    expect(lerPrimeiroAcesso(form([["fixo", "agua"], ["valor_agua", "90"], ["dia_agua", "40"]]), ["a"], false)).toMatchObject({ ok: false });
  });

  it("valores que não são opção são ignorados", () => {
    const r = lerPrimeiroAcesso(form([["momento", "__proto__"], ["fixo", "xyz"]]), ["a"], false);
    expect(r).toEqual({ ok: true, respostas: { modulos: [], projetos: [], partes: null, fixos: [] } });
  });
});

describe("perguntarDivisao", () => {
  it("só com 2+ pessoas e sem parte combinada", () => {
    expect(perguntarDivisao([null])).toBe(false);
    expect(perguntarDivisao([null, null])).toBe(true);
    expect(perguntarDivisao([60, null])).toBe(true);
    expect(perguntarDivisao([60, 40])).toBe(false);
  });
});
