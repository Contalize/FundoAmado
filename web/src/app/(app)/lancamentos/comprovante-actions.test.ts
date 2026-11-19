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

import { removerComprovante } from "./comprovante-actions";

describe("removerComprovante", () => {
  it("falha ao ler o lançamento não vira \"não tinha comprovante\" (LOG-14)", async () => {
    estado.leituras.lancamentos = { data: null, error: { code: "57014", message: "timeout" } };
    expect((await removerComprovante(ID)).error).toBe("Não foi possível remover o comprovante.");
    expect(gravacoes()).toEqual([]);
  });

  it("solta o vínculo e depois apaga o arquivo", async () => {
    estado.leituras.lancamentos = { data: { anexo_path: "h1/abc/nota.pdf" }, error: null };
    expect((await removerComprovante(ID)).error).toBeNull();
    expect(gravacoes()[0]).toMatchObject({ op: "update", arg: { anexo_path: null } });
    expect(estado.removidos).toEqual(["h1/abc/nota.pdf"]);
  });

  it("o lançamento sumiu entre a leitura e o update: avisa e não apaga o arquivo (LOG-24)", async () => {
    estado.leituras.lancamentos = { data: { anexo_path: "h1/abc/nota.pdf" }, error: null };
    estado.escrita = { data: [], error: null };
    expect((await removerComprovante(ID)).error).toBe("Lançamento não encontrado. Recarregue a página.");
    expect(estado.removidos).toEqual([]);
  });
});
