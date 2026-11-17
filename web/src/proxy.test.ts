import { describe, expect, it } from "vitest";
import { config } from "./proxy";

// O matcher diz QUAIS caminhos passam pelo proxy (e portanto pela checagem de sessão). O Next o compila com
// path-to-regexp; como aqui só há um grupo, o texto vale como regex ancorada.
const regex = new RegExp(`^${config.matcher[0]}$`);
const passaPeloProxy = (caminho: string) => regex.test(caminho);

describe("matcher do proxy", () => {
  it("o que o navegador busca sem sessão não passa pelo proxy", () => {
    for (const livre of [
      "/_next/static/chunks/abc.js",
      "/_next/image",
      "/favicon.ico",
      "/manifest.webmanifest",
      "/auth/confirm",
      "/zxing/zxing_reader.wasm",
      "/icon-192.png",
      "/icon-512.png",
      "/apple-touch-icon.png",
      "/marca/fundoamado.png",
      "/marca/icone.svg",
    ]) {
      expect(passaPeloProxy(livre), livre).toBe(false);
    }
  });

  it("as páginas e as rotas dinâmicas passam pelo proxy", () => {
    for (const protegida of ["/", "/login", "/dashboard", "/lancamentos", "/projetos/11111111-1111-4111-8111-111111111111"]) {
      expect(passaPeloProxy(protegida), protegida).toBe(true);
    }
  });

  it("terminar em extensão de imagem não escapa do proxy numa rota dinâmica", () => {
    for (const disfarcada of [
      "/projetos/x.png",
      "/projetos/x.svg",
      "/lancamentos/novo.webp",
      "/lancamentos/abc/editar.jpg",
      "/convites/x.gif",
      "/manifest.webmanifest/extra",
    ]) {
      expect(passaPeloProxy(disfarcada), disfarcada).toBe(true);
    }
  });
});
