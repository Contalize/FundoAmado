import { describe, expect, it } from "vitest";
import { TERMOS_VERSAO, aceitouTermosVigentes, erroDoAceite, metadadosDoAceite } from "./termos";

const formulario = (campos: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.set(k, v);
  return fd;
};

describe("aceitouTermosVigentes", () => {
  it("só a versão vigente vale", () => {
    expect(aceitouTermosVigentes({ termos_versao: TERMOS_VERSAO })).toBe(true);
    expect(aceitouTermosVigentes({ termos_versao: "2020-01-01" })).toBe(false);
  });

  it("conta sem aceite (antiga ou criada pelo painel) não vale", () => {
    for (const metadados of [undefined, null, {}, "texto", { display_name: "Ana" }]) {
      expect(aceitouTermosVigentes(metadados)).toBe(false);
    }
  });
});

describe("erroDoAceite", () => {
  it("exige as duas caixas", () => {
    expect(erroDoAceite(formulario({}))).toMatch(/Termos de Uso/);
    expect(erroDoAceite(formulario({ aceiteTermos: "on" }))).toMatch(/18 anos/);
    expect(erroDoAceite(formulario({ maioridade: "on" }))).toMatch(/Termos de Uso/);
    expect(erroDoAceite(formulario({ aceiteTermos: "on", maioridade: "on" }))).toBeNull();
  });
});

describe("metadadosDoAceite", () => {
  it("grava a versão e a hora do servidor", () => {
    expect(metadadosDoAceite(new Date("2026-11-03T12:00:00Z"))).toEqual({
      termos_versao: TERMOS_VERSAO,
      termos_aceitos_em: "2026-11-03T12:00:00.000Z",
    });
  });
});
