import { describe, expect, it } from "vitest";
import { multiplicadorQuantidade, quantidadeDoBipe, subtotalItens } from "./compras";
import { compararEmbalagens, custoNormalizado, lerNumero } from "./embalagem";

describe("custoNormalizado", () => {
  it("preço por 100 g, 100 ml e por unidade", () => {
    expect(custoNormalizado({ preco: 20, tamanho: 400, unidade: "g" })?.valor).toBeCloseTo(5);
    expect(custoNormalizado({ preco: 9, tamanho: 1, unidade: "l" })?.valor).toBeCloseTo(0.9);
    expect(custoNormalizado({ preco: 18, tamanho: 12, unidade: "un" })).toEqual({ eixo: "unidade", valor: 1.5 });
  });
  it("kg e g chegam ao mesmo número", () => {
    const kg = custoNormalizado({ preco: 10, tamanho: 1, unidade: "kg" });
    const g = custoNormalizado({ preco: 10, tamanho: 1000, unidade: "g" });
    expect(kg?.valor).toBeCloseTo(g!.valor);
  });
  it("rejeita preço ou tamanho inválido", () => {
    expect(custoNormalizado({ preco: 0, tamanho: 400, unidade: "g" })).toBeNull();
    expect(custoNormalizado({ preco: 5, tamanho: -1, unidade: "g" })).toBeNull();
    expect(custoNormalizado({ preco: NaN, tamanho: 1, unidade: "g" })).toBeNull();
  });
});

describe("compararEmbalagens", () => {
  it("requeijão: 200 g a R$ 9,00 vence 400 g a R$ 20,00 em 10%", () => {
    const r = compararEmbalagens({ preco: 20, tamanho: 400, unidade: "g" }, { preco: 9, tamanho: 200, unidade: "g" });
    expect(r?.tipo).toBe("vence");
    if (r?.tipo !== "vence") return;
    expect(r.vencedor).toBe("b");
    expect(r.economiaPct).toBeCloseTo(10);
    expect(r.equivalente).toBe(18);
    expect(r.economiaReais).toBe(2);
  });
  it("mistura de eixos é incomparável", () => {
    expect(compararEmbalagens({ preco: 5, tamanho: 500, unidade: "g" }, { preco: 5, tamanho: 500, unidade: "ml" })?.tipo).toBe(
      "incomparavel",
    );
    expect(compararEmbalagens({ preco: 5, tamanho: 500, unidade: "g" }, { preco: 5, tamanho: 6, unidade: "un" })?.tipo).toBe(
      "incomparavel",
    );
  });
  it("diferença abaixo da tolerância é empate", () => {
    // 5,00 vs 5,01 por 100 g: 0,2%
    expect(compararEmbalagens({ preco: 5, tamanho: 100, unidade: "g" }, { preco: 10.02, tamanho: 200, unidade: "g" })?.tipo).toBe(
      "empate",
    );
  });
  it("falta de número válido devolve null", () => {
    expect(compararEmbalagens({ preco: 5, tamanho: 0, unidade: "g" }, { preco: 5, tamanho: 1, unidade: "g" })).toBeNull();
  });
  it("unidades por pacote: 12 un a R$ 18 perde para 6 un a R$ 8", () => {
    const r = compararEmbalagens({ preco: 18, tamanho: 12, unidade: "un" }, { preco: 8, tamanho: 6, unidade: "un" });
    expect(r?.tipo === "vence" && r.vencedor).toBe("b");
  });
});

describe("lerNumero", () => {
  it("aceita vírgula e ponto, recusa o resto", () => {
    expect(lerNumero("1,5")).toBe(1.5);
    expect(lerNumero(" 400 ")).toBe(400);
    expect(lerNumero("")).toBeNull();
    expect(lerNumero("0")).toBeNull();
    expect(lerNumero("-3")).toBeNull();
    expect(lerNumero("400g")).toBeNull();
    expect(lerNumero("1.000")).toBeNull(); // milhar em pt-BR, não 1
    expect(lerNumero("1.25")).toBe(1.25);
  });
});

describe("quantidade do bipe não se mistura com o tamanho da embalagem", () => {
  it("só inteiro de 2 a 99; 1, vazio e lixo não gravam; '400 g' é inválido", () => {
    expect(quantidadeDoBipe("3")).toBe(3);
    expect(quantidadeDoBipe("1")).toBeNull();
    expect(quantidadeDoBipe("")).toBeNull();
    expect(quantidadeDoBipe("400 g")).toBe("invalida");
    expect(quantidadeDoBipe("0")).toBe("invalida");
    expect(quantidadeDoBipe("2,5")).toBe("invalida");
    expect(quantidadeDoBipe("100")).toBe("invalida");
  });
  it("tamanho em gramas no texto da quantidade continua sem multiplicar o subtotal", () => {
    expect(multiplicadorQuantidade("400 g")).toBe(1);
    expect(subtotalItens([{ preco: 20, quantidade: "400 g" }])).toBe(20);
    expect(subtotalItens([{ preco: 5.9, quantidade: "3" }])).toBe(17.7);
  });
});
