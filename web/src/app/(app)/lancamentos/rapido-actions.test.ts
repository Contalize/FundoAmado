import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  leituras: {} as Record<string, { data: unknown; error: Erro | null }>,
  inserts: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      let linha: Record<string, unknown> | null = null;
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              if (linha) {
                estado.inserts.push(linha);
                return Promise.resolve({ data: { id: "novo" }, error: null }).then(ok, ko);
              }
              return Promise.resolve(estado.leituras[tabela] ?? { data: [], error: null }).then(ok, ko);
            };
          }
          if (prop === "insert") {
            return (l: Record<string, unknown>) => {
              linha = l;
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

import { lancarGastoRapidoTextoLivre } from "./rapido-actions";

const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }, { id: "m2" }] };

beforeEach(() => {
  estado.ctx = ctx;
  estado.inserts = [];
  estado.leituras = {
    categorias: { data: [{ id: "c1", household_id: "h1", nome: "Alimentação", nivel1: "Despesa Variável", nivel2: null }], error: null },
    formas_pagamento: { data: [{ id: "f1", household_id: "h1", nome: "Pix" }], error: null },
    lancamentos: { data: [], error: null },
  };
});

describe("lancarGastoRapidoTextoLivre", () => {
  it("grava com família e autor do contexto", async () => {
    const r = await lancarGastoRapidoTextoLivre("Padaria 45,90");
    expect(r).toMatchObject({ error: null, id: "novo", valor: 45.9 });
    expect(estado.inserts[0]).toMatchObject({ household_id: "h1", created_by: "u1", valor: 45.9, resp_type: "member" });
  });

  it("falha ao ler categorias, formas ou o histórico: não grava nem culpa o cadastro (LOG-14)", async () => {
    for (const tabela of ["categorias", "formas_pagamento", "lancamentos"]) {
      estado.leituras[tabela] = { data: null, error: { code: "57014", message: "timeout" } };
      const r = await lancarGastoRapidoTextoLivre("Padaria 45,90");
      expect(r.error).toBe("Não foi possível salvar o lançamento rápido.");
      estado.leituras[tabela] = { data: tabela === "lancamentos" ? [] : (estado.leituras[tabela].data ?? []), error: null };
    }
    expect(estado.inserts).toEqual([]);
  });

  it("passa pelas regras do formulário: valor acima do teto e descrição longa voltam com erro (QUA-10)", async () => {
    expect((await lancarGastoRapidoTextoLivre("Casa 99999999999")).error).toBe("Valor acima do limite.");
    expect((await lancarGastoRapidoTextoLivre(`${"a".repeat(201)} 10,00`)).error).toBe(
      "A descrição pode ter até 200 caracteres.",
    );
    expect(estado.inserts).toEqual([]);
  });

  it("valor do histórico com sobra de ponto flutuante é arredondado ao centavo", async () => {
    estado.leituras.lancamentos = {
      data: [{ descricao: "Luz", categoria_id: "c1", forma_pagamento_id: "f1", tipo: "Despesa", valor: 120.30000000000001 }],
      error: null,
    };
    await lancarGastoRapidoTextoLivre("Luz");
    expect(estado.inserts[0]).toMatchObject({ valor: 120.3 });
  });
});
