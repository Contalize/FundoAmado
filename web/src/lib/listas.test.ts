import { describe, expect, it } from "vitest";
import { diaCurto, montarParticipantes, nomeDaCopia, resumoDaLista } from "./listas";

const membros = [
  { id: "m1", nome: "Ana" },
  { id: "m2", nome: "Bia" },
];

describe("montarParticipantes", () => {
  it("junta membros e nomes de fora, sem repetir", () => {
    expect(montarParticipantes(["m1", "m1"], ["  Zé   Silva ", "ana", ""], membros)).toEqual([
      { membro_id: "m1", nome: "Ana", partes: 1 },
      { membro_id: null, nome: "Zé Silva", partes: 1 },
    ]);
  });

  it("recusa id que não é da família", () => {
    expect(montarParticipantes(["outro"], [], membros)).toBeNull();
  });

  it("não fixa em duas pessoas", () => {
    expect(montarParticipantes(["m1", "m2"], ["C", "D", "E"], membros)).toHaveLength(5);
  });
});

describe("nomeDaCopia", () => {
  it("numera a partir de 2 e pula o que existe", () => {
    expect(nomeDaCopia("Churrasco", ["Churrasco"])).toBe("Churrasco 2");
    expect(nomeDaCopia("Churrasco 2", ["churrasco 2", "Churrasco 3"])).toBe("Churrasco 4");
  });

  it("cabe em 60 caracteres", () => {
    expect(nomeDaCopia("x".repeat(60), []).length).toBe(60);
  });
});

describe("resumo da lista", () => {
  it("só mostra o que existe", () => {
    expect(resumoDaLista({ tipo: "rotina" }, 0)).toBe("");
    expect(diaCurto("2026-12-19")).toBe("sáb 19/12");
    expect(resumoDaLista({ tipo: "evento", data_evento: "2026-12-19", orcamento: 300 }, 4).replace(/\s/g, " ")).toBe(
      "Evento · sáb 19/12 · até R$ 300,00 · 4 pessoas",
    );
  });
});
