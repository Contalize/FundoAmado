import { describe, expect, it } from "vitest";
import { ehTelaDeFluxo, periodoDaUrl } from "./navegacao";

describe("ehTelaDeFluxo", () => {
  it("reconhece novo e editar lançamento", () => {
    expect(ehTelaDeFluxo("/lancamentos/novo")).toBe(true);
    expect(ehTelaDeFluxo("/lancamentos/abc-123/editar")).toBe(true);
    expect(ehTelaDeFluxo("/lancamentos/novo/")).toBe(true);
    expect(ehTelaDeFluxo("/lancamentos/transferir")).toBe(true);
  });

  it("telas comuns continuam com o menu", () => {
    expect(ehTelaDeFluxo("/lancamentos")).toBe(false);
    expect(ehTelaDeFluxo("/dashboard")).toBe(false);
    expect(ehTelaDeFluxo("/projetos/novo")).toBe(false);
    expect(ehTelaDeFluxo("/lancamentos/abc/editar/outra")).toBe(false);
  });
});

describe("periodoDaUrl", () => {
  it("lê mês e ano válidos", () => {
    expect(periodoDaUrl("9", "2026")).toEqual({ mes: 9, ano: 2026 });
  });

  it("ignora o que falta ou não é um mês/ano plausível", () => {
    expect(periodoDaUrl(null, "2026")).toBeNull();
    expect(periodoDaUrl("9", null)).toBeNull();
    expect(periodoDaUrl("13", "2026")).toBeNull();
    expect(periodoDaUrl("0", "2026")).toBeNull();
    expect(periodoDaUrl("9", "1850")).toBeNull();
    expect(periodoDaUrl("abc", "2026")).toBeNull();
    expect(periodoDaUrl("9.5", "2026")).toBeNull();
  });
});
