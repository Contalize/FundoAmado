import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  leituras: {} as Record<string, { data: unknown; error: Erro | null }>,
  filtros: [] as [string, string, unknown][],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
              Promise.resolve(estado.leituras[tabela] ?? { data: [], error: null }).then(ok, ko);
          }
          if (prop === "eq") {
            return (col: string, valor: unknown) => {
              estado.filtros.push([tabela, col, valor]);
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

import { dadosParaLancar } from "./rapido-actions";

beforeEach(() => {
  estado.ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }, { id: "m2" }] };
  estado.filtros = [];
  estado.leituras = {
    categorias: { data: [{ id: "c1", household_id: "h1", nome: "Alimentação", nivel1: "Despesa Variável", nivel2: "Padaria" }], error: null },
    formas_pagamento: { data: [{ id: "f1", household_id: "h1", nome: "Pix" }], error: null },
    contas: { data: [{ id: "k1", nome: "Nubank", tipo: "corrente", resp_type: "member", arquivada: false }], error: null },
    cartoes: { data: [], error: null },
    projetos: {
      data: [
        { id: "p1", nome: "Viagem", icone: "✈️", status: "Ativo", resp_type: "casal", resp_member_id: null, data_inicio: "2027-01-10", data_limite: "2027-01-20" },
        // Sem início (ou antes da 0036, sem a coluna): nunca é sugerido, então nem vai para o modal.
        { id: "p2", nome: "Reforma", icone: "🔨", status: "Ativo", resp_type: "casal", resp_member_id: null, data_limite: "2027-06-01" },
      ],
      error: null,
    },
    lancamentos: {
      data: [
        { descricao: "Padaria", categoria_id: "c1", tipo: "Despesa", forma_pagamento_id: "f1", conta_id: "k1", cartao_id: null, fornecedor: "Pão Quente" },
        { descricao: "Padaria", categoria_id: "c1", tipo: "Despesa", forma_pagamento_id: "f2", conta_id: null, cartao_id: "v1", fornecedor: null },
      ],
      error: null,
    },
  };
});

describe("dadosParaLancar (modal do +)", () => {
  it("sem sessão: erro, nada lido", async () => {
    estado.ctx = null;
    const r = await dadosParaLancar();
    expect(r.error).toBeTruthy();
    expect(r.dados).toBeUndefined();
  });

  it("lê só da família do contexto e devolve os atalhos de categoria pelo histórico", async () => {
    const r = await dadosParaLancar();
    expect(r.error).toBeNull();
    expect(r.dados).toMatchObject({
      categorias: [{ id: "c1" }],
      formas: [{ id: "f1" }],
      contas: [{ id: "k1", tipo: "corrente" }],
      cartoes: [],
      frequentes: { Despesa: ["c1"], Receita: [] },
      porDescricao: { padaria: "c1" },
      // "Pix → Nubank" e o último cartão: a conta já vem marcada no modal.
      contaPorForma: { f1: "k1" },
      cartaoRecente: "v1",
      // "Onde foi?": os locais já usados em cada categoria (só das linhas que a pessoa pode ver).
      lugaresPorCategoria: { c1: ["Pão Quente"] },
    });
    for (const tabela of ["categorias", "formas_pagamento", "contas", "cartoes", "lancamentos"]) {
      expect(estado.filtros).toContainEqual([tabela, "household_id", "h1"]);
    }
  });

  it("projetos com período (início e fim) vão para a sugestão; falha ao lê-los não impede lançar", async () => {
    const r = await dadosParaLancar();
    expect(r.dados?.projetos).toEqual([
      { id: "p1", nome: "Viagem", icone: "✈️", status: "Ativo", resp_type: "casal", resp_member_id: null, data_inicio: "2027-01-10", data_limite: "2027-01-20" },
    ]);
    expect(estado.filtros).toContainEqual(["projetos", "household_id", "h1"]);
    estado.leituras.projetos = { data: null, error: { code: "57014", message: "timeout" } };
    const semProjetos = await dadosParaLancar();
    expect(semProjetos.error).toBeNull();
    expect(semProjetos.dados?.projetos).toEqual([]);
  });

  it("falha ao ler categorias ou formas: erro, sem lista vazia que pareça cadastro faltando", async () => {
    for (const tabela of ["categorias", "formas_pagamento", "lancamentos"]) {
      const guardado = estado.leituras[tabela];
      estado.leituras[tabela] = { data: null, error: { code: "57014", message: "timeout" } };
      const r = await dadosParaLancar();
      expect(r.error).toBe("Não foi possível carregar as categorias e formas de pagamento.");
      estado.leituras[tabela] = guardado;
    }
  });

  it("contas e cartões sem a migração (tabela ausente): seguem como lista vazia", async () => {
    estado.leituras.contas = { data: null, error: { code: "PGRST205", message: "Could not find the table 'public.contas'" } };
    estado.leituras.cartoes = { data: null, error: { code: "PGRST205", message: "Could not find the table 'public.cartoes'" } };
    const r = await dadosParaLancar();
    expect(r.error).toBeNull();
    expect(r.dados).toMatchObject({ contas: [], cartoes: [] });
  });
});
