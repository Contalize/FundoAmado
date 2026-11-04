import { describe, expect, it } from "vitest";
import { resolverPagador } from "./pagador";

const membros = [{ id: "m1" }, { id: "m2" }];
const casal = { respType: "casal" as const, tipo: "Despesa", membros };

describe("resolverPagador", () => {
  it("linha individual ou receita: sempre sem pagador, mesmo com o campo preenchido", () => {
    expect(resolverPagador({ ...casal, respType: "member", campo: "m1", padrao: "m1" })).toEqual({ ok: true, valor: null });
    expect(resolverPagador({ ...casal, tipo: "Receita", campo: "m1", padrao: "m1" })).toEqual({ ok: true, valor: null });
    // nem a checagem de família roda: o valor é descartado
    expect(resolverPagador({ ...casal, respType: "member", campo: "intruso", padrao: undefined })).toEqual({ ok: true, valor: null });
  });

  it("campo ausente: vale o padrão (ao criar, quem lança; ao editar, não mexe)", () => {
    expect(resolverPagador({ ...casal, campo: null, padrao: "m1" })).toEqual({ ok: true, valor: "m1" });
    expect(resolverPagador({ ...casal, campo: null, padrao: undefined })).toEqual({ ok: true, valor: undefined });
  });

  it("campo vazio: não informado", () => {
    expect(resolverPagador({ ...casal, campo: "", padrao: "m1" })).toEqual({ ok: true, valor: null });
  });

  it("membro da família: grava ele", () => {
    expect(resolverPagador({ ...casal, campo: "m2", padrao: "m1" })).toEqual({ ok: true, valor: "m2" });
  });

  it("id de fora da família (ou arquivo no lugar do texto): recusa", () => {
    const erro = { ok: false, erro: "Quem pagou não é da família." };
    expect(resolverPagador({ ...casal, campo: "m9", padrao: "m1" })).toEqual(erro);
    expect(resolverPagador({ ...casal, campo: new File([], "m1"), padrao: "m1" })).toEqual(erro);
  });
});
