import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const estado = vi.hoisted(() => ({ user: null as null | { sub: string } }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: { getClaims: async () => ({ data: estado.user ? { claims: estado.user } : null }) },
  }),
}));

import { updateSession } from "./middleware";

const pedido = (caminho: string, method = "GET") => new NextRequest(`http://localhost:3000${caminho}`, { method });
const destino = (r: Response) => r.headers.get("location");

beforeEach(() => {
  estado.user = null;
});

describe("updateSession", () => {
  it("sem sessão: página protegida vai para o login; as públicas passam", async () => {
    expect(destino(await updateSession(pedido("/dashboard")))).toBe("http://localhost:3000/login");
    expect(destino(await updateSession(pedido("/login")))).toBeNull();
    expect(destino(await updateSession(pedido("/cadastro")))).toBeNull();
  });

  it("com sessão: abrir o login ou o cadastro (GET) leva ao dashboard", async () => {
    estado.user = { sub: "u1" };
    expect(destino(await updateSession(pedido("/login")))).toBe("http://localhost:3000/dashboard");
    expect(destino(await updateSession(pedido("/cadastro")))).toBe("http://localhost:3000/dashboard");
    expect(destino(await updateSession(pedido("/dashboard")))).toBeNull();
  });

  it("com sessão: o POST do formulário de login NÃO é redirecionado (o 307 refaria o POST em /dashboard)", async () => {
    estado.user = { sub: "u1" };
    const resposta = await updateSession(pedido("/login", "POST"));
    expect(destino(resposta)).toBeNull();
    expect(resposta.status).toBe(200);
  });
});
