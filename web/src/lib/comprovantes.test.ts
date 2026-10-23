import { describe, expect, it } from "vitest";
import { caminhoDoComprovante, caminhoValido, dimensoesReduzidas, extensaoDoTipo } from "./comprovantes";

const HH = "11111111-1111-4111-8111-111111111111";
const LANC = "22222222-2222-4222-8222-222222222222";
const ARQ = "33333333-3333-4333-8333-333333333333";

describe("extensaoDoTipo", () => {
  it("só imagem e PDF", () => {
    expect(extensaoDoTipo("image/jpeg")).toBe("jpg");
    expect(extensaoDoTipo("image/png")).toBe("png");
    expect(extensaoDoTipo("image/webp")).toBe("webp");
    expect(extensaoDoTipo("application/pdf")).toBe("pdf");
    expect(extensaoDoTipo("application/x-msdownload")).toBeNull();
    expect(extensaoDoTipo("image/svg+xml")).toBeNull(); // svg pode carregar script
    expect(extensaoDoTipo("")).toBeNull();
  });
});

describe("caminho do comprovante", () => {
  it("monta família/lançamento/arquivo.ext", () => {
    expect(caminhoDoComprovante(HH, LANC, ARQ, "jpg")).toBe(`${HH}/${LANC}/${ARQ}.jpg`);
  });

  it("aceita só o caminho da própria família e do próprio lançamento", () => {
    const ok = caminhoDoComprovante(HH, LANC, ARQ, "pdf");
    expect(caminhoValido(ok, HH, LANC)).toBe(true);
    expect(caminhoValido(ok, "99999999-9999-4999-8999-999999999999", LANC)).toBe(false);
    expect(caminhoValido(ok, HH, "99999999-9999-4999-8999-999999999999")).toBe(false);
  });

  it("recusa extensão fora da lista, subpasta e truque de caminho", () => {
    expect(caminhoValido(`${HH}/${LANC}/${ARQ}.exe`, HH, LANC)).toBe(false);
    expect(caminhoValido(`${HH}/${LANC}/${ARQ}.jpg.exe`, HH, LANC)).toBe(false);
    expect(caminhoValido(`${HH}/${LANC}/sub/${ARQ}.jpg`, HH, LANC)).toBe(false);
    expect(caminhoValido(`${HH}/${LANC}/../${ARQ}.jpg`, HH, LANC)).toBe(false);
    expect(caminhoValido(`${HH}/${LANC}/nome-qualquer.jpg`, HH, LANC)).toBe(false);
    expect(caminhoValido("", HH, LANC)).toBe(false);
  });
});

describe("dimensoesReduzidas", () => {
  it("foto de celular grande encolhe mantendo a proporção", () => {
    expect(dimensoesReduzidas(4000, 3000, 1600)).toEqual({ largura: 1600, altura: 1200 });
    expect(dimensoesReduzidas(3000, 4000, 1600)).toEqual({ largura: 1200, altura: 1600 });
  });

  it("imagem já pequena não muda", () => {
    expect(dimensoesReduzidas(800, 600, 1600)).toEqual({ largura: 800, altura: 600 });
  });
});
