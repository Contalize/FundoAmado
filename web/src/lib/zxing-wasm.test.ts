import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// O leitor de código de barras serve o .wasm do próprio site (public/zxing/) em vez do CDN padrão da biblioteca.
// Ao atualizar o zxing-wasm, a cópia precisa ser refeita: cp node_modules/zxing-wasm/dist/reader/zxing_reader.wasm public/zxing/
describe("zxing_reader.wasm servido pelo site", () => {
  it("é idêntico ao da versão instalada", () => {
    const publicado = readFileSync("public/zxing/zxing_reader.wasm");
    const instalado = readFileSync("node_modules/zxing-wasm/dist/reader/zxing_reader.wasm");
    expect(publicado.equals(instalado)).toBe(true);
  });
});
