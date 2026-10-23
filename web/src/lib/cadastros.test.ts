import { describe, expect, it } from "vitest";
import { ehGrupoCategoria, formaEhCredito, nomeDeCadastro } from "./cadastros";

describe("nomeDeCadastro", () => {
  it("apara e junta espaços repetidos", () => {
    expect(nomeDeCadastro("  Pets   e   Veterinário ")).toBe("Pets e Veterinário");
  });

  it("recusa vazio e nome longo demais", () => {
    expect(nomeDeCadastro("   ")).toBeNull();
    expect(nomeDeCadastro("")).toBeNull();
    expect(nomeDeCadastro("a".repeat(61))).toBeNull();
    expect(nomeDeCadastro("a".repeat(60))).toBe("a".repeat(60));
  });
});

describe("ehGrupoCategoria", () => {
  it("só aceita os 4 grupos que o app entende", () => {
    for (const g of ["Despesa Fixa", "Despesa Variável", "Investimento", "Receita"]) {
      expect(ehGrupoCategoria(g)).toBe(true);
    }
    expect(ehGrupoCategoria("Qualquer coisa")).toBe(false);
    expect(ehGrupoCategoria("")).toBe(false);
    expect(ehGrupoCategoria(undefined)).toBe(false);
  });
});

describe("formaEhCredito", () => {
  it("reconhece Crédito ignorando maiúsculas e espaços", () => {
    expect(formaEhCredito("Crédito")).toBe(true);
    expect(formaEhCredito("  crédito ")).toBe(true);
    expect(formaEhCredito("Débito")).toBe(false);
  });
});
