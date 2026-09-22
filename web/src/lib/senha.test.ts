import { describe, expect, it } from "vitest";
import { SENHA_MIN, validarSenha } from "./senha";

describe("validarSenha", () => {
  it("aceita senha válida e igual à confirmação", () => {
    expect(validarSenha("abcdefgh", "abcdefgh")).toBeNull();
  });

  it("rejeita quando as senhas não coincidem", () => {
    expect(validarSenha("abcdefgh", "abcdefgX")).toBe("As senhas não coincidem.");
  });

  it(`rejeita senha com menos de ${SENHA_MIN} caracteres`, () => {
    expect(validarSenha("abc", "abc")).toBe(`A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`);
  });

  it("checa o tamanho mínimo exato", () => {
    const curta = "a".repeat(SENHA_MIN - 1);
    const certa = "a".repeat(SENHA_MIN);
    expect(validarSenha(curta, curta)).not.toBeNull();
    expect(validarSenha(certa, certa)).toBeNull();
  });
});
