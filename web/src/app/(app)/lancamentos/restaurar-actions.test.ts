import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  registro: null as null | { em: string; ator_id: string | null; antes: unknown },
  erroLeitura: null as null | Erro,
  erroInsert: null as null | Erro,
  consultas: [] as string[],
  filtros: [] as [string, unknown][],
  inseridos: [] as unknown[],
  revalidados: [] as string[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({
  revalidatePath: (caminho: string) => {
    estado.revalidados.push(caminho);
  },
}));
vi.mock("next/navigation", () => ({ redirect: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      estado.consultas.push(tabela);
      let insercao: unknown = undefined;
      const cadeia: Record<string, unknown> = {
        select: () => cadeia,
        eq: (coluna: string, valor: unknown) => {
          estado.filtros.push([coluna, valor]);
          return cadeia;
        },
        maybeSingle: () => cadeia,
        insert: (linha: unknown) => {
          insercao = linha;
          estado.inseridos.push(linha);
          return cadeia;
        },
        then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
          Promise.resolve(
            insercao !== undefined
              ? { data: null, error: estado.erroInsert }
              : { data: estado.registro, error: estado.erroLeitura },
          ).then(ok, ko),
      };
      return cadeia;
    },
  }),
}));

import { restaurarLancamento } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }] };
const antes = {
  id: ID,
  household_id: "h1",
  data: "2026-11-05",
  descricao: "Mercado",
  categoria_id: "c1",
  forma_pagamento_id: "f1",
  tipo: "Despesa",
  resp_type: "casal",
  valor: 87.5,
  status_pagamento: "Pago",
  created_by: "u1",
  anexo_path: "h1/x/a.pdf",
};
const agora = () => new Date().toISOString();
const erroDoBanco: Erro = { code: "57014", message: "canceling statement due to statement timeout (detalhe interno)" };

beforeEach(() => {
  estado.ctx = ctx;
  estado.registro = { em: agora(), ator_id: "u1", antes };
  estado.erroLeitura = null;
  estado.erroInsert = null;
  estado.consultas = [];
  estado.filtros = [];
  estado.inseridos = [];
  estado.revalidados = [];
});

describe("restaurarLancamento", () => {
  it("sem sessão: recusa e não consulta o banco", async () => {
    estado.ctx = null;
    expect(await restaurarLancamento(1)).toEqual({ error: "Sua sessão expirou. Entre de novo." });
    expect(estado.consultas).toEqual([]);
  });

  it("identificador inválido (zero, negativo, fracionário, texto): recusa antes de consultar", async () => {
    for (const ruim of [0, -1, 1.5, Number.NaN, "7" as unknown as number]) {
      expect(await restaurarLancamento(ruim), String(ruim)).toEqual({ error: "Exclusão inválida." });
    }
    expect(estado.consultas).toEqual([]);
  });

  it("lê a exclusão escopada pela família e restaura mantendo o autor, sem o comprovante", async () => {
    expect(await restaurarLancamento(42)).toEqual({ error: null });
    expect(estado.filtros).toEqual([
      ["id", 42],
      ["household_id", "h1"],
      ["tabela", "lancamentos"],
      ["acao", "DELETE"],
    ]);
    expect(estado.inseridos).toHaveLength(1);
    expect(estado.inseridos[0]).toMatchObject({ id: ID, household_id: "h1", descricao: "Mercado", created_by: "u1" });
    expect(estado.inseridos[0]).not.toHaveProperty("anexo_path");
    expect(estado.revalidados).toEqual(["/dashboard", "/lancamentos", "/projetos", "/projetos/[id]"]);
  });

  it("exclusão não encontrada (ou de outra família): recusa sem inserir", async () => {
    estado.registro = null;
    expect((await restaurarLancamento(42)).error).toBe("Não encontrei essa exclusão para desfazer.");
    expect(estado.inseridos).toEqual([]);
  });

  it("só quem excluiu desfaz", async () => {
    estado.registro = { em: agora(), ator_id: "u2", antes };
    expect((await restaurarLancamento(42)).error).toBe("Só quem excluiu pode desfazer.");
    estado.registro = { em: agora(), ator_id: null, antes };
    expect((await restaurarLancamento(42)).error).toBe("Só quem excluiu pode desfazer.");
    expect(estado.inseridos).toEqual([]);
  });

  it("passou da janela de 2 minutos: recusa", async () => {
    estado.registro = { em: new Date(Date.now() - 3 * 60 * 1000).toISOString(), ator_id: "u1", antes };
    expect((await restaurarLancamento(42)).error).toMatch(/Passou o tempo/);
    expect(estado.inseridos).toEqual([]);
  });

  it("lançamento de outra pessoa: só o autor restaura", async () => {
    estado.registro = { em: agora(), ator_id: "u1", antes: { ...antes, created_by: "u2" } };
    expect((await restaurarLancamento(42)).error).toBe("Só o autor do lançamento pode restaurá-lo.");
    expect(estado.inseridos).toEqual([]);
  });

  it("linha incompleta, de outra família ou com texto possivelmente cortado: não insere", async () => {
    const semValor: Record<string, unknown> = { ...antes };
    delete semValor.valor;
    for (const ruim of [semValor, { ...antes, household_id: "h2" }, { ...antes, obs: "a".repeat(300) }, null]) {
      estado.registro = { em: agora(), ator_id: "u1", antes: ruim };
      expect((await restaurarLancamento(42)).error).toBe("Não dá para restaurar este lançamento.");
    }
    expect(estado.inseridos).toEqual([]);
  });

  it("conflito de índice único (fixo relançado ou extrato reimportado): mensagem clara", async () => {
    estado.erroInsert = { code: "23505", message: "duplicate key value violates unique constraint" };
    expect((await restaurarLancamento(42)).error).toBe("Já existe um lançamento igual a este. Confira o Extrato.");
    expect(estado.revalidados).toEqual([]);
  });

  it("erro do banco vira mensagem genérica, sem o detalhe interno", async () => {
    estado.erroInsert = erroDoBanco;
    const r = await restaurarLancamento(42);
    expect(r.error).toBe("Não foi possível restaurar o lançamento.");
    expect(r.error).not.toMatch(/timeout|interno/);
  });

  it("erro ao ler o histórico: não insere", async () => {
    estado.erroLeitura = erroDoBanco;
    expect((await restaurarLancamento(42)).error).toBe("Não foi possível desfazer: falha ao ler o histórico.");
    expect(estado.inseridos).toEqual([]);
  });
});
