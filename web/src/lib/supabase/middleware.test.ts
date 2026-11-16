import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { TERMOS_VERSAO } from "@/lib/termos";

type Claims = { sub: string; user_metadata?: Record<string, unknown> };
type CookieNovo = { name: string; value: string; options: Record<string, unknown> };
const estado = vi.hoisted(() => ({ user: null as null | Claims, renovados: [] as CookieNovo[] }));

// `renovados`: o getClaims() renovou o token e o @supabase/ssr grava os cookies novos pelo setAll.
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _chave: string, opcoes: { cookies: { setAll: (c: CookieNovo[]) => void } }) => ({
    auth: {
      getClaims: async () => {
        if (estado.renovados.length > 0) opcoes.cookies.setAll(estado.renovados);
        return { data: estado.user ? { claims: estado.user } : null };
      },
    },
  }),
}));

import { updateSession } from "./middleware";

const pedido = (caminho: string, method = "GET") => new NextRequest(`http://localhost:3000${caminho}`, { method });
const destino = (r: Response) => r.headers.get("location");
const comAceite: Claims = { sub: "u1", user_metadata: { termos_versao: TERMOS_VERSAO, modulos: ["planejar"] } };

beforeEach(() => {
  estado.user = null;
  estado.renovados = [];
});

describe("updateSession", () => {
  it("sem sessão: página protegida vai para o login; as públicas passam", async () => {
    expect(destino(await updateSession(pedido("/dashboard")))).toBe("http://localhost:3000/login");
    for (const publica of ["/", "/login", "/cadastro", "/termos", "/privacidade"]) {
      expect(destino(await updateSession(pedido(publica))), publica).toBeNull();
    }
  });

  it("com sessão: abrir a apresentação, o login ou o cadastro (GET) leva ao dashboard", async () => {
    estado.user = comAceite;
    expect(destino(await updateSession(pedido("/")))).toBe("http://localhost:3000/dashboard");
    expect(destino(await updateSession(pedido("/login")))).toBe("http://localhost:3000/dashboard");
    expect(destino(await updateSession(pedido("/cadastro")))).toBe("http://localhost:3000/dashboard");
    expect(destino(await updateSession(pedido("/dashboard")))).toBeNull();
  });

  it("com sessão: o POST do formulário de login NÃO é redirecionado (o 307 refaria o POST em /dashboard)", async () => {
    estado.user = comAceite;
    const resposta = await updateSession(pedido("/login", "POST"));
    expect(destino(resposta)).toBeNull();
    expect(resposta.status).toBe(200);
  });

  it("logado sem aceitar a versão vigente: qualquer tela do app leva ao aceite", async () => {
    for (const metadados of [undefined, {}, { termos_versao: "2020-01-01" }]) {
      estado.user = { sub: "u1", user_metadata: metadados };
      expect(destino(await updateSession(pedido("/dashboard?mes=3&ano=2026")))).toBe(
        "http://localhost:3000/aceitar-termos",
      );
      expect(destino(await updateSession(pedido("/onboarding")))).toBe("http://localhost:3000/aceitar-termos");
    }
  });

  it("logado sem aceite: a própria tela de aceite, os textos e os POST passam", async () => {
    estado.user = { sub: "u1" };
    for (const livre of ["/aceitar-termos", "/termos", "/privacidade"]) {
      expect(destino(await updateSession(pedido(livre))), livre).toBeNull();
    }
    expect(destino(await updateSession(pedido("/aceitar-termos", "POST")))).toBeNull();
  });

  it("aceitou mas ainda não escolheu os módulos: o app leva à escolha (o onboarding vem antes)", async () => {
    estado.user = { sub: "u1", user_metadata: { termos_versao: TERMOS_VERSAO } };
    expect(destino(await updateSession(pedido("/dashboard")))).toBe("http://localhost:3000/modulos");
    expect(destino(await updateSession(pedido("/mais")))).toBe("http://localhost:3000/modulos");
    for (const livre of ["/modulos", "/onboarding", "/termos"]) {
      expect(destino(await updateSession(pedido(livre))), livre).toBeNull();
    }
    expect(destino(await updateSession(pedido("/dashboard", "POST")))).toBeNull();
  });

  it("escolher nenhum módulo também conta como escolha", async () => {
    estado.user = { sub: "u1", user_metadata: { termos_versao: TERMOS_VERSAO, modulos: [] } };
    expect(destino(await updateSession(pedido("/dashboard")))).toBeNull();
  });

  it("redirect logo depois de renovar o token leva os cookies novos (senão a sessão cai por reuso)", async () => {
    estado.user = { sub: "u1" };
    estado.renovados = [{ name: "sb-x-auth-token", value: "novo", options: { path: "/", sameSite: "lax" } }];
    const resposta = await updateSession(pedido("/dashboard"));
    expect(destino(resposta)).toBe("http://localhost:3000/aceitar-termos");
    expect(resposta.cookies.get("sb-x-auth-token")?.value).toBe("novo");
  });
});
