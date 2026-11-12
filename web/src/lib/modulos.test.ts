import { describe, expect, it } from "vitest";
import { TODOS_OS_MODULOS, moduloNaBarra, modulosDoFormulario, modulosEscolhidos } from "./modulos";

describe("modulosEscolhidos", () => {
  it("sem escolha gravada: null (o 1º acesso pergunta)", () => {
    for (const metadados of [undefined, null, {}, { modulos: "projetos" }, "texto"]) {
      expect(modulosEscolhidos(metadados)).toBeNull();
    }
  });

  it("devolve na ordem do menu e ignora o que não é módulo", () => {
    expect(modulosEscolhidos({ modulos: ["mercado", "xyz", "planejar"] })).toEqual(["mercado", "planejar"]);
  });

  it("escolher nenhum é uma escolha (só o financeiro)", () => {
    expect(modulosEscolhidos({ modulos: [] })).toEqual([]);
  });
});

describe("modulosDoFormulario", () => {
  it("só as caixas de módulos conhecidos, sem repetir", () => {
    const fd = new FormData();
    for (const v of ["tarefas", "projetos", "tarefas", "__proto__", "planejar"]) fd.append("modulo", v);
    expect(modulosDoFormulario(fd)).toEqual(["planejar", "projetos", "tarefas"]);
  });

  it("todos marcados", () => {
    const fd = new FormData();
    for (const v of TODOS_OS_MODULOS) fd.append("modulo", v);
    expect(modulosDoFormulario(fd)).toEqual(TODOS_OS_MODULOS);
  });
});

describe("moduloNaBarra", () => {
  it("o 1º ligado, pulando o Planejar (ele abre por Finanças)", () => {
    expect(moduloNaBarra(["planejar", "projetos", "casa"])).toBe("projetos");
    expect(moduloNaBarra(["casal", "mercado"])).toBe("mercado");
  });

  it("só o Planejar, ou nada: a vaga fica sem módulo", () => {
    expect(moduloNaBarra(["planejar"])).toBeUndefined();
    expect(moduloNaBarra([])).toBeUndefined();
  });
});
