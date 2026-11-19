import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };
type Resultado = { data: unknown; error: Erro | null };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  leituras: {} as Record<string, Resultado>, // select, por tabela
  escrita: { data: [{ id: "x" }], error: null } as Resultado, // insert / update / delete
  chamadas: [] as { tabela: string; op: string; arg: unknown; filtros: [string, unknown][] }[],
  removidos: [] as string[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    storage: {
      from: () => ({
        remove: async (caminhos: string[]) => {
          estado.removidos.push(...caminhos);
          return { error: null };
        },
      }),
    },
    from: (tabela: string) => {
      const chamada = { tabela, op: "select", arg: undefined as unknown, filtros: [] as [string, unknown][] };
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              estado.chamadas.push(chamada);
              const r = chamada.op === "select" ? (estado.leituras[tabela] ?? { data: null, error: null }) : estado.escrita;
              return Promise.resolve(r).then(ok, ko);
            };
          }
          if (prop === "insert" || prop === "update" || prop === "delete") {
            return (arg?: unknown) => {
              chamada.op = prop;
              chamada.arg = arg;
              return proxy;
            };
          }
          if (prop === "eq") {
            return (coluna: string, valor: unknown) => {
              chamada.filtros.push([coluna, valor]);
              return proxy;
            };
          }
          return () => proxy;
        },
      });
      return proxy;
    },
  }),
}));

const ID = "11111111-1111-4111-8111-111111111111";
const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }] };
const form = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
};
const gravacoes = () => estado.chamadas.filter((c) => c.op !== "select");

beforeEach(() => {
  estado.ctx = ctx;
  estado.leituras = {};
  estado.escrita = { data: [{ id: "x" }], error: null };
  estado.chamadas = [];
  estado.removidos = [];
});

import { criarTarefa, editarTarefa, excluirTarefa, mudarStatus } from "./actions";

describe("tarefas", () => {
  it("prazo impossível (30/02) é recusado antes do banco (LOG-22)", async () => {
    const r = await criarTarefa(form({ titulo: "Ligar", prazo: "2026-02-30", prioridade: "Média", escopo: "eu" }));
    expect(r.error).toBe("Prazo inválido.");
    expect(estado.chamadas).toHaveLength(0);
  });

  it("id que não é uuid não vai ao banco (SEG-10)", async () => {
    expect((await editarTarefa("x", form({ titulo: "a", prioridade: "Média", status: "A fazer" }))).error).toBe("Tarefa inválida.");
    expect((await mudarStatus("1 or 1=1", "Concluída")).error).toBe("Tarefa inválida.");
    expect((await excluirTarefa("x")).error).toBe("Tarefa inválida.");
    expect(estado.chamadas).toHaveLength(0);
  });

  it("mudar status ou excluir tarefa que sumiu não diz que deu certo (LOG-24)", async () => {
    estado.escrita = { data: [], error: null };
    expect((await mudarStatus(ID, "Concluída")).error).toBe("Tarefa não encontrada. Recarregue a página.");
    expect((await excluirTarefa(ID)).error).toBe("Tarefa não encontrada. Recarregue a página.");
  });

  it("excluir escopa pela família do contexto", async () => {
    expect((await excluirTarefa(ID)).error).toBeNull();
    expect(gravacoes()[0]).toMatchObject({ tabela: "tarefas", op: "delete", filtros: [["id", ID], ["household_id", "h1"]] });
  });
});
