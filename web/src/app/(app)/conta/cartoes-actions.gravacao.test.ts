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

import { arquivarCartao, editarCartao, excluirCartao, pagarFatura } from "./cartoes-actions";

// Gravações de cartão (LOG-24) e a data da fatura (LOG-22). A leitura do formulário (lerCartao) tem testes à parte.
describe("cartões: gravação", () => {
  const dados = { nome: "Nubank", fechamento: "25", vencimento: "5" };

  it("editar, arquivar ou excluir cartão que sumiu não diz que salvou", async () => {
    estado.escrita = { data: [], error: null };
    const msg = "Cartão não encontrado. Recarregue a página.";
    expect((await editarCartao(ID, form(dados))).error).toBe(msg);
    expect((await arquivarCartao(ID, true)).error).toBe(msg);
    expect((await excluirCartao(ID)).error).toBe(msg);
  });

  it("arquivar só aceita booleano", async () => {
    expect((await arquivarCartao(ID, "sim" as unknown as boolean)).error).toBe("Cartão inválido.");
    expect(estado.chamadas).toHaveLength(0);
  });

  it("fatura com data impossível não chega ao banco", async () => {
    expect((await pagarFatura(ID, "2026-02-30", form({}))).error).toBe("Fatura inválida.");
    expect((await pagarFatura(ID, 20261105 as unknown as string, form({}))).error).toBe("Fatura inválida.");
  });

  it("limite com milhar: \"5.000\" grava R$ 5.000, não R$ 5 (NAV-01)", async () => {
    await editarCartao(ID, form({ ...dados, limite: "5.000" }));
    expect(gravacoes()[0].arg).toMatchObject({ limite: 5000 });
  });
});
