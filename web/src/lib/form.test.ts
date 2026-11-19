import { describe, expect, it } from "vitest";
import { ehUuid, moedaParaNumero, numero, numeroBR, opcional, porcentagem, texto } from "./form";

function formDataCom(campos: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [chave, valor] of Object.entries(campos)) fd.set(chave, valor);
  return fd;
}

describe("texto", () => {
  it("lê e aparara espaços", () => {
    expect(texto(formDataCom({ nome: "  Afonso  " }), "nome")).toBe("Afonso");
  });

  it("campo ausente vira string vazia", () => {
    expect(texto(new FormData(), "nome")).toBe("");
  });

  it("campo presente e vazio também vira string vazia", () => {
    expect(texto(formDataCom({ nome: "" }), "nome")).toBe("");
  });
});

describe("numero", () => {
  it("faz parse de número", () => {
    expect(numero(formDataCom({ valor: "12.5" }), "valor")).toBe(12.5);
  });

  it("campo ausente vira 0", () => {
    expect(numero(new FormData(), "valor")).toBe(0);
  });

  it("campo presente e vazio vira 0", () => {
    expect(numero(formDataCom({ valor: "" }), "valor")).toBe(0);
  });

  // NAV-01 / LOG-23: "5.000" no limite do cartão gravava R$ 5,00.
  it.each([
    ["5.000", 5000],
    ["25.000", 25000],
    ["1.250", 1250],
    ["1.250.000", 1250000],
    ["1.250,90", 1250.9],
    ["45.90", 45.9],
    ["45,90", 45.9],
    ["R$ 45,90", 45.9],
    ["R$ 1.250,90", 1250.9],
    ["-50", -50],
  ])("número escrito em português: %s → %d", (valor, esperado) => {
    expect(numero(formDataCom({ valor }), "valor")).toBe(esperado);
  });

  it("moedaParaNumero (cliente) usa a mesma regra", () => {
    expect(moedaParaNumero("5.000")).toBe(5000);
    expect(moedaParaNumero(" R$ 1.250,90 ")).toBe(1250.9);
    expect(moedaParaNumero("")).toBe(0);
  });

  it("o que não é número vira NaN (quem chama recusa)", () => {
    expect(numero(formDataCom({ valor: "abc" }), "valor")).toBeNaN();
    expect(numeroBR("12,3,4")).toBeNaN();
  });
});

describe("opcional", () => {
  it("valor real passa direto (trimado)", () => {
    expect(opcional(formDataCom({ obs: " oi " }), "obs")).toBe("oi");
  });

  it("campo ausente vira null", () => {
    expect(opcional(new FormData(), "obs")).toBeNull();
  });

  it("campo presente e vazio também vira null (não string vazia)", () => {
    expect(opcional(formDataCom({ obs: "" }), "obs")).toBeNull();
  });
});

describe("porcentagem", () => {
  it("aceita valores dentro de 0..100", () => {
    expect(porcentagem("0")).toBe(0);
    expect(porcentagem("50")).toBe(50);
    expect(porcentagem("100")).toBe(100);
  });

  it("string vazia é inválida (null) — não pode virar 0% em silêncio", () => {
    expect(porcentagem("")).toBeNull();
    expect(porcentagem("   ")).toBeNull();
  });

  it("null (campo ausente) é inválido — quem chama decide o default", () => {
    expect(porcentagem(null)).toBeNull();
  });

  it("fora da faixa 0..100 é inválido", () => {
    expect(porcentagem("-1")).toBeNull();
    expect(porcentagem("101")).toBeNull();
  });

  it("não numérico é inválido", () => {
    expect(porcentagem("abc")).toBeNull();
  });
});

describe("ehUuid", () => {
  it("aceita um uuid e recusa o resto", () => {
    expect(ehUuid("0bd1cbf8-97a2-4d6e-8d44-1c2f3a4b5c6d")).toBe(true);
    expect(ehUuid("0BD1CBF8-97A2-4D6E-8D44-1C2F3A4B5C6D")).toBe(true);
    expect(ehUuid("não-é-uuid")).toBe(false);
    expect(ehUuid("")).toBe(false);
    expect(ehUuid("0bd1cbf8-97a2-4d6e-8d44-1c2f3a4b5c6d'; drop table x;--")).toBe(false);
    expect(ehUuid(undefined)).toBe(false);
  });
});
