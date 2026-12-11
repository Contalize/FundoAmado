import { describe, expect, it } from "vitest";
import { ehTelaDeFluxo, periodoDaUrl, caminhoDeVolta, hrefDoExtrato } from "./navegacao";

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

describe("caminhoDeVolta", () => {
  const P = "11111111-1111-4111-8111-111111111111";

  it("aceita só os destinos do app: Início, Divisão e um projeto, com mes, ano e aba", () => {
    for (const ok of [
      "/dashboard",
      "/dashboard?mes=11&ano=2026",
      "/cartoes",
      "/lancamentos/divisao?mes=9&ano=2026",
      `/projetos/${P}`,
      `/projetos/${P}?aba=lancamentos`,
    ]) {
      expect(caminhoDeVolta(ok), ok).toBe(ok);
    }
  });

  it("recusa URL externa, caminho relativo ao protocolo, barra invertida, quebra de linha e outros caminhos", () => {
    for (const ruim of [
      "https://evil.com",
      "//evil.com",
      "/\\evil.com",
      "/dashboard\n",
      "/DASHBOARD",
      "/dashboard\r\nSet-Cookie: x=1",
      "/dashboard#x",
      "/dashboard?next=https://evil.com",
      "/dashboard?mes=1&ano=2&aba=a&mes=2",
      "/conta",
      "/cartoes/../conta",
      "/cartoesx",
      "/projetos/não-é-uuid",
      "/dashboard/../conta",
      "javascript:alert(1)",
      "",
    ]) {
      expect(caminhoDeVolta(ruim), JSON.stringify(ruim)).toBeNull();
    }
    for (const naoTexto of [undefined, null, 5, ["/dashboard"], { a: 1 }]) {
      expect(caminhoDeVolta(naoTexto)).toBeNull();
    }
  });
});

describe("hrefDoExtrato", () => {
  const filtros = { q: "pão de açúcar", cartao: "c1", categoria: "k1", tipo: "", situacao: "Pago", resp: "casal" };

  it("leva mês, ano e os filtros preenchidos, com o texto codificado", () => {
    expect(hrefDoExtrato(3, 2026, filtros)).toBe(
      "/lancamentos?mes=3&ano=2026&q=p%C3%A3o+de+a%C3%A7%C3%BAcar&cartao=c1&categoria=k1&situacao=Pago&resp=casal",
    );
  });

  it("tira só o filtro pedido e mantém os outros", () => {
    expect(hrefDoExtrato(3, 2026, filtros, "cartao")).toBe(
      "/lancamentos?mes=3&ano=2026&q=p%C3%A3o+de+a%C3%A7%C3%BAcar&categoria=k1&situacao=Pago&resp=casal",
    );
    expect(hrefDoExtrato(12, 2025, { cartao: "c1" }, "cartao")).toBe("/lancamentos?mes=12&ano=2025");
  });
});
