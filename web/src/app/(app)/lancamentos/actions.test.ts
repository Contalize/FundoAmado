import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  lancamento: null as null | { recorrente_id: string | null; data: string },
  erroLeitura: null as null | Erro,
  erroPulo: null as null | Erro,
  arquivos: [] as { name: string }[],
  apagados: [{ id: "x" }] as { id: string }[],
  erroDelete: null as null | Erro,
  eventos: [] as string[],
  pulo: null as null | Record<string, unknown>,
  removidos: [] as string[],
  filtrosDelete: [] as [string, unknown][],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    storage: {
      from: () => ({
        list: async () => ({ data: estado.arquivos, error: null }),
        remove: async (caminhos: string[]) => {
          estado.eventos.push("remover");
          estado.removidos.push(...caminhos);
          return { error: null };
        },
      }),
    },
    from: (tabela: string) => {
      let operacao: "select" | "insert" | "delete" = "select";
      let linha: Record<string, unknown> = {};
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              if (operacao === "insert") {
                estado.eventos.push("pulo");
                estado.pulo = linha;
                return Promise.resolve({ data: null, error: estado.erroPulo }).then(ok, ko);
              }
              if (operacao === "delete") {
                estado.eventos.push("excluir");
                return Promise.resolve({ data: estado.apagados, error: estado.erroDelete }).then(ok, ko);
              }
              return Promise.resolve({ data: estado.lancamento, error: estado.erroLeitura }).then(ok, ko);
            };
          }
          if (prop === "insert") {
            return (l: Record<string, unknown>) => {
              operacao = "insert";
              linha = l;
              return proxy;
            };
          }
          if (prop === "delete") {
            return () => {
              operacao = "delete";
              return proxy;
            };
          }
          if (prop === "eq") {
            return (col: string, valor: unknown) => {
              if (operacao === "delete" && tabela === "lancamentos") estado.filtrosDelete.push([col, valor]);
              return proxy;
            };
          }
          return () => proxy; // select, maybeSingle, returns…
        },
      });
      return proxy;
    },
  }),
}));

import { excluirLancamento } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
const ausente: Erro = { code: "PGRST205", message: "Could not find the table 'public.recorrentes_pulados'" };

beforeEach(() => {
  estado.ctx = ctx;
  estado.lancamento = { recorrente_id: "fx1", data: "2026-10-15" };
  estado.erroLeitura = null;
  estado.erroPulo = null;
  estado.arquivos = [];
  estado.apagados = [{ id: ID }];
  estado.erroDelete = null;
  estado.eventos = [];
  estado.pulo = null;
  estado.removidos = [];
  estado.filtrosDelete = [];
});

describe("excluirLancamento", () => {
  it("lançamento de fixo: lembra o pulo do mês ANTES de excluir (Extrato e Início se comportam igual)", async () => {
    expect(await excluirLancamento(ID)).toEqual({ error: null });
    expect(estado.eventos).toEqual(["pulo", "excluir"]);
    expect(estado.pulo).toEqual({
      recorrente_id: "fx1",
      household_id: "h1",
      competencia: "2026-10-01",
      created_by: "u1",
    });
  });

  it("lançamento comum: não grava pulo nenhum", async () => {
    estado.lancamento = { recorrente_id: null, data: "2026-10-15" };
    expect(await excluirLancamento(ID)).toEqual({ error: null });
    expect(estado.eventos).toEqual(["excluir"]);
  });

  it("já estava pulado (23505) ou o recurso ainda não existe (tabela ausente): segue e exclui", async () => {
    estado.erroPulo = { code: "23505", message: "duplicate key" };
    expect((await excluirLancamento(ID)).error).toBeNull();
    expect(estado.eventos).toEqual(["pulo", "excluir"]);

    estado.eventos = [];
    estado.erroPulo = ausente;
    expect((await excluirLancamento(ID)).error).toBeNull();
    expect(estado.eventos).toEqual(["pulo", "excluir"]);
  });

  it("falha ao lembrar o pulo por outro motivo: NÃO exclui (o fixo voltaria)", async () => {
    estado.erroPulo = { code: "42501", message: "permission denied" };
    const r = await excluirLancamento(ID);
    expect(r.error).toBeTruthy();
    expect(estado.eventos).toEqual(["pulo"]);
  });

  it("os arquivos do comprovante saem antes da linha, com o caminho em minúsculas", async () => {
    estado.arquivos = [{ name: "a.jpg" }];
    await excluirLancamento(ID.toUpperCase());
    expect(estado.eventos).toEqual(["pulo", "remover", "excluir"]);
    expect(estado.removidos).toEqual([`h1/${ID}/a.jpg`]);
  });

  it("lançamento que não existe ou não é visível: não encontrado, nada é apagado", async () => {
    estado.lancamento = null;
    const r = await excluirLancamento(ID);
    expect(r.error).toMatch(/não encontrado/i);
    expect(estado.eventos).toEqual([]);
  });

  it("soAPagar: o delete é condicional e avisa se o status mudou no meio do caminho", async () => {
    expect((await excluirLancamento(ID, { soAPagar: true })).error).toBeNull();
    expect(estado.filtrosDelete).toContainEqual(["status_pagamento", "A Pagar"]);

    estado.apagados = []; // alguém marcou como pago: nenhuma linha casou
    const r = await excluirLancamento(ID, { soAPagar: true });
    expect(r.error).toMatch(/mudou/i);
  });

  it("sem sessão ou id inválido", async () => {
    estado.ctx = null;
    expect((await excluirLancamento(ID)).error).toMatch(/sessão/i);
    estado.ctx = ctx;
    expect((await excluirLancamento("nao-e-uuid")).error).toMatch(/sessão/i);
  });
});
