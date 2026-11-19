import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  tabelas: {} as Record<string, { data?: unknown; error?: Erro | null }>,
  insertErros: [] as (Erro | null)[], // um por insert, na ordem
  updateErros: [] as (Erro | null)[], // um por update, na ordem
  inserts: [] as { tabela: string; linha: Record<string, unknown> }[],
  updates: [] as { tabela: string; linha: Record<string, unknown> }[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      let ehInsert = false;
      let ehUpdate = false;
      let linha: Record<string, unknown> = {};
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              if (ehInsert) {
                estado.inserts.push({ tabela, linha });
                return Promise.resolve({ data: null, error: estado.insertErros.shift() ?? null }).then(ok, ko);
              }
              if (ehUpdate) {
                estado.updates.push({ tabela, linha });
                return Promise.resolve({ data: null, error: estado.updateErros.shift() ?? null }).then(ok, ko);
              }
              return Promise.resolve({ error: null, data: [], ...(estado.tabelas[tabela] ?? {}) }).then(ok, ko);
            };
          }
          if (prop === "insert") {
            return (l: Record<string, unknown>) => {
              ehInsert = true;
              linha = l;
              return proxy;
            };
          }
          if (prop === "update") {
            return (l: Record<string, unknown>) => {
              ehUpdate = true;
              linha = l;
              return proxy;
            };
          }
          return () => proxy; // select, eq, gte, lt, order, returns, maybeSingle, delete…
        },
      });
      return proxy;
    },
  }),
}));

import { criarReceitaFixa, lancarReceitasFixasSozinhas } from "./receitas-fixas-actions";

const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }, { id: "m2" }] };
const ausente: Erro = { code: "PGRST205", message: "Could not find the table 'public.receitas_fixas'" };
const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";

const formulario = (campos: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  return fd;
};
const campos = {
  descricao: "Salário",
  valor: "5000",
  dia: "5",
  categoriaId: UUID_A,
  formaPagamentoId: UUID_B,
};

const receita = (id: string, dia: number, extra: Record<string, unknown> = {}) => ({
  id,
  household_id: "h1",
  member_id: "m1",
  descricao: `Receita ${id}`,
  valor: 3000,
  dia_recebimento: dia,
  categoria_id: `cat-${id}`,
  forma_pagamento_id: "f1",
  ativo: true,
  ultima_competencia: null,
  ...extra,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-13T15:00:00Z")); // 13/10/2026 12h em Brasília
  estado.ctx = ctx;
  estado.tabelas = {};
  estado.insertErros = [];
  estado.updateErros = [];
  estado.inserts = [];
  estado.updates = [];
});

describe("criarReceitaFixa", () => {
  it("sem sessão recusa", async () => {
    estado.ctx = null;
    expect((await criarReceitaFixa(formulario(campos))).error).toBeTruthy();
    expect(estado.inserts).toEqual([]);
  });

  it("grava a receita no nome de quem cadastra, mesmo que o formulário mande outro membro", async () => {
    estado.tabelas.categorias = { data: { nivel1: "Receita" } };
    estado.tabelas.formas_pagamento = { data: { nome: "Pix" } };
    const r = await criarReceitaFixa(formulario({ ...campos, memberId: "m2", member_id: "m2" }));
    expect(r.error).toBeNull();
    expect(estado.inserts).toHaveLength(1);
    expect(estado.inserts[0].tabela).toBe("receitas_fixas");
    expect(estado.inserts[0].linha).toMatchObject({ household_id: "h1", member_id: "m1", valor: 5000, dia_recebimento: 5 });
  });

  it("recusa categoria que não é de receita", async () => {
    estado.tabelas.categorias = { data: { nivel1: "Moradia" } };
    estado.tabelas.formas_pagamento = { data: { nome: "Pix" } };
    expect((await criarReceitaFixa(formulario(campos))).error).toBe("Categoria inválida para receita.");
    expect(estado.inserts).toEqual([]);
  });

  it("\"Cartao de credito\", sem acento, também é Crédito (LOG-21)", async () => {
    estado.tabelas.categorias = { data: { nivel1: "Receita" } };
    estado.tabelas.formas_pagamento = { data: { nome: "Cartao de credito" } };
    expect((await criarReceitaFixa(formulario(campos))).error).toBe("Forma de recebimento inválida.");
  });

  it("recusa a forma Crédito mesmo que o formulário a mande", async () => {
    estado.tabelas.categorias = { data: { nivel1: "Receita" } };
    estado.tabelas.formas_pagamento = { data: { nome: "Crédito" } };
    expect((await criarReceitaFixa(formulario(campos))).error).toBe("Forma de recebimento inválida.");
    expect(estado.inserts).toEqual([]);
  });

  it("recusa dia e valor inválidos antes de consultar o banco", async () => {
    expect((await criarReceitaFixa(formulario({ ...campos, dia: "32" }))).error).toBe("Dia de recebimento inválido.");
    expect((await criarReceitaFixa(formulario({ ...campos, valor: "0" }))).error).toBe("Valor inválido.");
    expect(estado.inserts).toEqual([]);
  });

  it("janela já aberta: a receita nova entra na hora, sem esperar a rotina do dia seguinte (NAV-09)", async () => {
    estado.tabelas.categorias = { data: { nivel1: "Receita" } };
    estado.tabelas.formas_pagamento = { data: { nome: "Pix" } };
    estado.tabelas.receitas_fixas = { data: [receita("nova", 15)] }; // o que a rotina lê depois do cadastro
    expect((await criarReceitaFixa(formulario({ ...campos, dia: "15" }))).error).toBeNull();
    expect(estado.inserts.map((i) => i.tabela)).toEqual(["receitas_fixas", "lancamentos"]);
    expect(estado.inserts[1].linha).toMatchObject({ receita_fixa_id: "nova", data: "2026-10-15" });
  });

  it("antes da 0031 explica o que falta", async () => {
    estado.tabelas.categorias = { data: { nivel1: "Receita" } };
    estado.tabelas.formas_pagamento = { data: { nome: "Pix" } };
    estado.insertErros = [ausente];
    expect((await criarReceitaFixa(formulario(campos))).error).toContain("0031");
  });
});

describe("lancarReceitasFixasSozinhas", () => {
  it("sem sessão não faz nada", async () => {
    estado.ctx = null;
    expect(await lancarReceitasFixasSozinhas()).toEqual({ lancados: 0, erro: false });
  });

  it("antes da 0031 (tabela ausente) não faz nada e não é erro", async () => {
    estado.tabelas.receitas_fixas = { data: null, error: ausente };
    expect(await lancarReceitasFixasSozinhas()).toEqual({ lancados: 0, erro: false });
    expect(estado.inserts).toEqual([]);
  });

  it("lança como 'A receber' (nunca recebida), individual e ligada à receita fixa, e lembra o mês", async () => {
    estado.tabelas.receitas_fixas = { data: [receita("a", 15)] }; // vence dia 15: a 2 dias
    const r = await lancarReceitasFixasSozinhas();
    expect(r).toEqual({ lancados: 1, erro: false });
    expect(estado.inserts[0].linha).toMatchObject({
      tipo: "Receita",
      status_pagamento: "A Pagar",
      resp_type: "member",
      resp_member_id: "m1",
      split_pct: null,
      receita_fixa_id: "a",
      data: "2026-10-15",
      data_pagamento: "2026-10-15",
      created_by: "u1",
    });
    expect(estado.updates).toEqual([{ tabela: "receitas_fixas", linha: { ultima_competencia: "2026-10" } }]);
  });

  it("não lança fora da janela de 7 dias nem depois de vencida", async () => {
    estado.tabelas.receitas_fixas = { data: [receita("longe", 28), receita("passou", 5)] };
    expect((await lancarReceitasFixasSozinhas()).lancados).toBe(0);
    expect(estado.inserts).toEqual([]);
  });

  it("não lança de novo no mês em que já lançou (mesmo que a pessoa tenha excluído o lançamento)", async () => {
    estado.tabelas.receitas_fixas = { data: [receita("a", 15, { ultima_competencia: "2026-10" })] };
    expect((await lancarReceitasFixasSozinhas()).lancados).toBe(0);
    expect(estado.inserts).toEqual([]);
  });

  it("não lança se uma receita parecida já foi lançada à mão no mês", async () => {
    estado.tabelas.receitas_fixas = { data: [receita("a", 15)] };
    estado.tabelas.lancamentos = {
      data: [{ receita_fixa_id: null, descricao: "Receita a", categoria_id: "outra", valor: 1, data: "2026-10-05" }],
    };
    expect((await lancarReceitasFixasSozinhas()).lancados).toBe(0);
    expect(estado.inserts).toEqual([]);
  });

  it("corrida entre aparelhos (23505) não é erro nem conta como lançamento novo", async () => {
    estado.tabelas.receitas_fixas = { data: [receita("a", 15)] };
    estado.insertErros = [{ code: "23505", message: "duplicate key" }];
    expect(await lancarReceitasFixasSozinhas()).toEqual({ lancados: 0, erro: false });
  });

  it("falha de verdade devolve erro e não marca o mês como lançado", async () => {
    estado.tabelas.receitas_fixas = { data: [receita("a", 15)] };
    estado.insertErros = [{ code: "XX000", message: "boom" }];
    expect(await lancarReceitasFixasSozinhas()).toEqual({ lancados: 0, erro: true });
    expect(estado.updates).toEqual([]);
  });

  it("a janela atravessa o mês: o salário do dia 2 entra em 26/10, na competência de novembro (LOG-04)", async () => {
    vi.setSystemTime(new Date("2026-10-26T15:00:00Z"));
    estado.tabelas.receitas_fixas = { data: [receita("a", 2, { ultima_competencia: "2026-10" })] };
    expect(await lancarReceitasFixasSozinhas()).toEqual({ lancados: 1, erro: false });
    expect(estado.inserts[0].linha).toMatchObject({ data: "2026-11-02", receita_fixa_id: "a" });
    expect(estado.updates).toEqual([{ tabela: "receitas_fixas", linha: { ultima_competencia: "2026-11" } }]);
  });

  it("no mês seguinte, o lembrete e o que foi lançado à mão valem para a competência do vencimento", async () => {
    vi.setSystemTime(new Date("2026-10-27T15:00:00Z"));
    estado.tabelas.receitas_fixas = { data: [receita("a", 2, { ultima_competencia: "2026-11" }), receita("b", 3)] };
    estado.tabelas.lancamentos = {
      data: [{ receita_fixa_id: null, descricao: "Receita b", categoria_id: "x", valor: 1, data: "2026-11-01" }],
    };
    expect((await lancarReceitasFixasSozinhas()).lancados).toBe(0);
    expect(estado.inserts).toEqual([]);
  });

  it("falha ao lembrar o mês não é engolida (LOG-14)", async () => {
    estado.tabelas.receitas_fixas = { data: [receita("a", 15)] };
    estado.updateErros = [{ code: "XX000", message: "boom" }];
    expect(await lancarReceitasFixasSozinhas()).toEqual({ lancados: 1, erro: true });
  });

  it("ignora receita fixa de outro membro (segunda trava, além do RLS)", async () => {
    estado.tabelas.receitas_fixas = { data: [receita("a", 15, { member_id: "m2" })] };
    expect((await lancarReceitasFixasSozinhas()).lancados).toBe(0);
    expect(estado.inserts).toEqual([]);
  });
});
