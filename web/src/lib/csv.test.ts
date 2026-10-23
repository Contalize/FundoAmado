import { describe, expect, it } from "vitest";
import { celulaCsv, linhaCsv } from "./csv";

describe("celulaCsv", () => {
  it("texto simples, número e vazio", () => {
    expect(celulaCsv("Mercado")).toBe("Mercado");
    expect(celulaCsv(12.5)).toBe("12.5");
    expect(celulaCsv(null)).toBe("");
    expect(celulaCsv(undefined)).toBe("");
  });

  it("aspas, ponto e vírgula e quebra de linha vão entre aspas", () => {
    expect(celulaCsv('Ele disse "oi"')).toBe('"Ele disse ""oi"""');
    expect(celulaCsv("a;b")).toBe('"a;b"');
    expect(celulaCsv("a\nb")).toBe('"a\nb"');
  });

  it("objeto vira JSON (e, por ter aspas, vai entre aspas)", () => {
    expect(celulaCsv({ valor: 100 })).toBe('"{""valor"":100}"');
  });

  it("célula que começaria uma fórmula vira texto", () => {
    expect(celulaCsv("=HYPERLINK(\"http://x\")")).toBe(`"'=HYPERLINK(""http://x"")"`);
    expect(celulaCsv("+55 11 99999")).toBe("'+55 11 99999");
    expect(celulaCsv("-1")).toBe("'-1");
    expect(celulaCsv("@SOMA(A1)")).toBe("'@SOMA(A1)");
    expect(celulaCsv("\tabc")).toBe("'\tabc");
  });
});

describe("linhaCsv", () => {
  it("junta com ponto e vírgula", () => {
    expect(linhaCsv(["a", 1, null, "x;y"])).toBe('a;1;;"x;y"');
  });
});
