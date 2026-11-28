import { describe, expect, it } from "vitest";
import { destinoDoLinkDeAuth, siteUrlDeProducao } from "./links-de-auth";

const busca = (q: string) => new URLSearchParams(q);

describe("destinoDoLinkDeAuth: link que caiu na raiz ou no login", () => {
  it("?code= na raiz vai para /auth/confirm (o caso do Site URL errado)", () => {
    expect(destinoDoLinkDeAuth("/", busca("code=abc-123"))).toBe("/auth/confirm?code=abc-123");
    expect(destinoDoLinkDeAuth("/login", busca("code=abc-123"))).toBe("/auth/confirm?code=abc-123");
  });

  it("token_hash com tipo válido segue; tipo estranho é descartado", () => {
    expect(destinoDoLinkDeAuth("/", busca("token_hash=h1&type=recovery"))).toBe("/auth/confirm?token_hash=h1&type=recovery");
    expect(destinoDoLinkDeAuth("/", busca("token_hash=h1&type=evil"))).toBe("/auth/confirm?token_hash=h1");
  });

  it("só code, token_hash e type passam: next e o resto da URL não são repassados", () => {
    const d = destinoDoLinkDeAuth("/", busca("code=c&next=//evil.com&redirect_to=http://evil.com&foo=bar"));
    expect(d).toBe("/auth/confirm?code=c");
    expect(d).not.toContain("evil");
  });

  it("outras rotas, ou sem code nem token_hash, ficam como estão", () => {
    expect(destinoDoLinkDeAuth("/dashboard", busca("code=c"))).toBeNull();
    expect(destinoDoLinkDeAuth("/auth/confirm", busca("code=c"))).toBeNull();
    expect(destinoDoLinkDeAuth("/", busca(""))).toBeNull();
    expect(destinoDoLinkDeAuth("/login", busca("erro=link-invalido"))).toBeNull();
  });

  it("caracteres especiais no código são codificados, não interpretados", () => {
    expect(destinoDoLinkDeAuth("/", busca("code=a%26b%3Dc"))).toBe("/auth/confirm?code=a%26b%3Dc");
  });
});

describe("siteUrlDeProducao: SITE_URL que serve para produção", () => {
  it("aceita https sem caminho e tira a barra final", () => {
    expect(siteUrlDeProducao("https://fundoamado.vercel.app")).toBe("https://fundoamado.vercel.app");
    expect(siteUrlDeProducao(" https://fundoamado.vercel.app/ ")).toBe("https://fundoamado.vercel.app");
  });

  it("recusa localhost, endereço local, http, caminho, query e valor vazio", () => {
    for (const ruim of [
      undefined,
      "",
      "http://localhost:3000",
      "https://localhost:3000",
      "https://127.0.0.1",
      "https://0.0.0.0",
      "http://fundoamado.vercel.app",
      "https://fundoamado.vercel.app/app",
      "https://fundoamado.vercel.app/?x=1",
      "fundoamado.vercel.app",
    ]) {
      expect(siteUrlDeProducao(ruim)).toBeNull();
    }
  });
});
