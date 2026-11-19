import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  categorias: { data: [] as unknown, error: null as Erro | null },
  forma: { data: null as unknown, error: null as Erro | null },
  existentes: new Set<string>(), // chaves que "já existem": o upsert as pula (ON CONFLICT DO NOTHING)
  chavesNoBanco: [] as { import_chave: string }[],
  manuaisNoBanco: [] as { data: string; valor: number; tipo: string }[],
  erroNoUpsert: null as null | { numero: number; erro: Erro }, // falha no n-ésimo upsert (1 = o primeiro)
  removidos: [] as { id: string }[],
  erroNoDelete: null as Erro | null,
  erroNaLeituraDeChaves: null as Erro | null,
  comAnexo: [] as { id: string }[], // resultado da checagem "o lote tem comprovante?" (select com anexo_path)
  chamadas: [] as { tabela: string; op: string; arg: unknown; opcoes: unknown; filtros: [string, unknown[]][] }[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      const chamada = { tabela, op: "select", arg: undefined as unknown, opcoes: undefined as unknown, filtros: [] as [string, unknown[]][] };
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              estado.chamadas.push(chamada);
              let resultado: { data: unknown; error: Erro | null };
              if (tabela === "categorias") resultado = estado.categorias;
              else if (tabela === "formas_pagamento") resultado = estado.forma;
              else if (chamada.op === "upsert") {
                const numero = estado.chamadas.filter((c) => c.op === "upsert").length;
                if (estado.erroNoUpsert?.numero === numero) resultado = { data: null, error: estado.erroNoUpsert.erro };
                else {
                  const novas = (chamada.arg as { import_chave: string }[]).filter((r) => !estado.existentes.has(r.import_chave));
                  resultado = { data: novas.map(() => ({ id: "x" })), error: null };
                }
              } else if (chamada.op === "delete") resultado = { data: estado.removidos, error: estado.erroNoDelete };
              else if (chamada.filtros.some(([coluna]) => coluna === "anexo_path")) resultado = { data: estado.comAnexo, error: null };
              else if (chamada.filtros.some(([coluna, resto]) => coluna === "import_chave" && resto[0] === null))
                resultado = { data: estado.manuaisNoBanco, error: null };
              else resultado = { data: estado.chavesNoBanco, error: estado.erroNaLeituraDeChaves };
              return Promise.resolve(resultado).then(ok, ko);
            };
          }
          if (prop === "upsert") {
            return (arg: unknown, opcoes: unknown) => {
              chamada.op = "upsert";
              chamada.arg = arg;
              chamada.opcoes = opcoes;
              return proxy;
            };
          }
          if (prop === "delete") {
            return () => {
              chamada.op = "delete";
              return proxy;
            };
          }
          if (["eq", "in", "not", "is", "gte", "lte"].includes(prop)) {
            return (coluna: string, ...resto: unknown[]) => {
              chamada.filtros.push([coluna, resto]);
              return proxy;
            };
          }
          return () => proxy; // select, order, range, returns, maybeSingle…
        },
      });
      return proxy;
    },
  }),
}));

import { chavesJaImportadas, desfazerImportacao, importarLancamentos } from "./importar-actions";
import type { EntradaImportacao, LinhaParaImportar } from "@/lib/importar";

const FORMA = "11111111-1111-4111-8111-111111111111";
const CAT_DESPESA = "22222222-2222-4222-8222-222222222222";
const CAT_RECEITA = "33333333-3333-4333-8333-333333333333";
const IMPORT = "44444444-4444-4444-8444-444444444444";
const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }, { id: "m2" }] };

const linha = (n: number, extra: Partial<LinhaParaImportar> = {}): LinhaParaImportar => ({
  data: "2026-01-05",
  descricao: `Compra ${n}`,
  valor: 10 + n,
  tipo: "Despesa",
  chave: `csv:chave-${n}`,
  categoriaId: CAT_DESPESA,
  ...extra,
});
const entrada = (linhas: LinhaParaImportar[], extra: Partial<EntradaImportacao> = {}): EntradaImportacao => ({
  linhas,
  formaPagamentoId: FORMA,
  respType: "eu",
  ...extra,
});
const upserts = () => estado.chamadas.filter((c) => c.op === "upsert");

beforeEach(() => {
  estado.ctx = ctx;
  estado.categorias = {
    data: [
      { id: CAT_DESPESA, nivel1: "Despesa Variável" },
      { id: CAT_RECEITA, nivel1: "Receita" },
    ],
    error: null,
  };
  estado.forma = { data: { id: FORMA }, error: null };
  estado.existentes = new Set();
  estado.chavesNoBanco = [];
  estado.manuaisNoBanco = [];
  estado.erroNoUpsert = null;
  estado.removidos = [];
  estado.erroNoDelete = null;
  estado.erroNaLeituraDeChaves = null;
  estado.comAnexo = [];
  estado.chamadas = [];
});

describe("importarLancamentos", () => {
  it("grava como lançamentos pagos do próprio usuário, todos no mesmo lote", async () => {
    const r = await importarLancamentos(entrada([linha(1), linha(2), linha(3, { tipo: "Receita", categoriaId: CAT_RECEITA })]));
    expect(r.error).toBeNull();
    expect(r).toMatchObject({ inseridos: 3, ignorados: 0 });
    expect(r.importId).toMatch(/^[0-9a-f-]{36}$/);

    const [chamada] = upserts();
    expect(chamada.tabela).toBe("lancamentos");
    // a chave é única por família E por quem importou: a linha "só minha" do parceiro não faz a sua ser pulada
    expect(chamada.opcoes).toEqual({ onConflict: "household_id,created_by,import_chave", ignoreDuplicates: true });
    const rows = chamada.arg as Record<string, unknown>[];
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      household_id: "h1",
      forma_pagamento_id: FORMA,
      resp_type: "member",
      resp_member_id: "m1",
      split_pct: null,
      status_pagamento: "Pago",
      created_by: "u1",
      data: "2026-01-05",
      data_pagamento: "2026-01-05",
      descricao: "Compra 1",
      categoria_id: CAT_DESPESA,
      tipo: "Despesa",
      valor: 11,
      import_chave: "csv:chave-1",
    });
    expect(new Set(rows.map((x) => x.import_id)).size).toBe(1);
    expect(rows[0].import_id).toBe(r.importId);
    expect(rows[2]).toMatchObject({ tipo: "Receita", categoria_id: CAT_RECEITA });
  });

  it("casal: divide 50/50 com mais de uma pessoa e 100% se está sozinho; nunca grava dono", async () => {
    await importarLancamentos(entrada([linha(1)], { respType: "casal" }));
    expect(upserts()[0].arg).toEqual([expect.objectContaining({ resp_type: "casal", resp_member_id: null, split_pct: 50 })]);

    estado.chamadas = [];
    estado.ctx = { ...ctx, members: [{ id: "m1" }] };
    await importarLancamentos(entrada([linha(1)], { respType: "casal" }));
    expect(upserts()[0].arg).toEqual([expect.objectContaining({ split_pct: 100 })]);
  });

  it("quem pagou: quem importa, só na despesa do casal (individual e receita ficam sem)", async () => {
    const linhas = [linha(1), linha(2, { tipo: "Receita", categoriaId: CAT_RECEITA })];
    await importarLancamentos(entrada(linhas, { respType: "casal" }));
    expect((upserts()[0].arg as Record<string, unknown>[]).map((r) => r.pago_por)).toEqual(["m1", null]);

    estado.chamadas = [];
    await importarLancamentos(entrada(linhas));
    expect((upserts()[0].arg as Record<string, unknown>[]).map((r) => r.pago_por)).toEqual([null, null]);
  });

  it("o que já foi importado (mesma chave) é pulado e contado", async () => {
    estado.existentes = new Set(["csv:chave-1", "csv:chave-2"]);
    const r = await importarLancamentos(entrada([linha(1), linha(2), linha(3)]));
    expect(r).toMatchObject({ error: null, inseridos: 1, ignorados: 2 });
  });

  it("nada novo: não devolve lote para desfazer", async () => {
    estado.existentes = new Set(["csv:chave-1"]);
    const r = await importarLancamentos(entrada([linha(1)]));
    expect(r).toMatchObject({ inseridos: 0, ignorados: 1 });
    expect(r.importId).toBeUndefined();
  });

  it("grava em lotes de 200", async () => {
    const muitas = Array.from({ length: 450 }, (_, i) => linha(i + 1));
    const r = await importarLancamentos(entrada(muitas));
    expect(r.inseridos).toBe(450);
    expect(upserts().map((c) => (c.arg as unknown[]).length)).toEqual([200, 200, 50]);
    // o mesmo lote em todas as chamadas
    const ids = new Set(upserts().flatMap((c) => (c.arg as { import_id: string }[]).map((x) => x.import_id)));
    expect(ids.size).toBe(1);
  });

  it("falha no meio: diz quantos já entraram e devolve o lote para desfazer", async () => {
    estado.erroNoUpsert = { numero: 2, erro: { code: "23514", message: "check" } };
    const r = await importarLancamentos(entrada(Array.from({ length: 300 }, (_, i) => linha(i + 1))));
    expect(r.error).toMatch(/200 lançamentos já tinham entrado/);
    expect(r.inseridos).toBe(200);
    expect(r.importId).toBeDefined();
  });

  it("antes da 0015 (coluna ausente) explica em vez de falhar sem dizer por quê", async () => {
    estado.erroNoUpsert = { numero: 1, erro: { code: "42703", message: "column import_chave does not exist" } };
    const r = await importarLancamentos(entrada([linha(1)]));
    expect(r.error).toMatch(/0015/);
  });

  it("não aceita lixo do navegador (nada chega ao banco)", async () => {
    const casos: [string, EntradaImportacao][] = [
      ["lista vazia", entrada([])],
      ["forma inválida", entrada([linha(1)], { formaPagamentoId: "x" })],
      ["responsável inválido", entrada([linha(1)], { respType: "outro" as "eu" })],
      ["data impossível", entrada([linha(1, { data: "2026-02-30" })])],
      ["data fora do padrão", entrada([linha(1, { data: "05/01/2026" })])],
      ["valor zero", entrada([linha(1, { valor: 0 })])],
      ["valor abaixo de um centavo", entrada([linha(1, { valor: 0.004 })])],
      ["valor com mais de 2 casas", entrada([linha(1, { valor: 10.005 })])],
      ["valor infinito", entrada([linha(1, { valor: Infinity })])],
      ["valor negativo", entrada([linha(1, { valor: -5 })])],
      ["valor não numérico", entrada([linha(1, { valor: "10" as unknown as number })])],
      ["descrição vazia", entrada([linha(1, { descricao: "  " })])],
      ["descrição enorme", entrada([linha(1, { descricao: "x".repeat(121) })])],
      ["tipo inválido", entrada([linha(1, { tipo: "Outro" as "Despesa" })])],
      ["categoria que não é uuid", entrada([linha(1, { categoriaId: "abc" })])],
      ["chave vazia", entrada([linha(1, { chave: "" })])],
      ["chaves repetidas", entrada([linha(1), linha(2, { chave: "csv:chave-1" })])],
      ["mais que o limite", entrada(Array.from({ length: 1001 }, (_, i) => linha(i + 1)))],
    ];
    for (const [nome, e] of casos) {
      const r = await importarLancamentos(e);
      expect(r.error, nome).toBeTruthy();
    }
    expect(estado.chamadas).toHaveLength(0);
  });

  it("categoria de outra família ou forma de outra família: recusa antes de gravar", async () => {
    estado.categorias = { data: [], error: null };
    expect((await importarLancamentos(entrada([linha(1)]))).error).toBe("Categoria inválida.");

    estado.categorias = { data: [{ id: CAT_DESPESA, nivel1: "Despesa Variável" }], error: null };
    estado.forma = { data: null, error: null };
    expect((await importarLancamentos(entrada([linha(1)]))).error).toBe("Forma de pagamento inválida.");
    expect(upserts()).toHaveLength(0);
  });

  it("categoria que não serve para o tipo da linha", async () => {
    // despesa numa categoria de Receita, e receita numa categoria de despesa
    expect((await importarLancamentos(entrada([linha(1, { categoriaId: CAT_RECEITA })]))).error).toMatch(/não serve/);
    expect((await importarLancamentos(entrada([linha(1, { tipo: "Receita" })]))).error).toMatch(/não serve/);
    expect(upserts()).toHaveLength(0);
  });

  it("confere categoria e forma só na família do contexto", async () => {
    await importarLancamentos(entrada([linha(1)]));
    const categorias = estado.chamadas.find((c) => c.tabela === "categorias");
    const formas = estado.chamadas.find((c) => c.tabela === "formas_pagamento");
    expect(categorias?.filtros).toEqual(expect.arrayContaining([["household_id", ["h1"]], ["id", [[CAT_DESPESA]]]]));
    expect(formas?.filtros).toEqual(expect.arrayContaining([["household_id", ["h1"]], ["id", [FORMA]]]));
  });

  it("sem sessão não mexe em nada", async () => {
    estado.ctx = null;
    expect((await importarLancamentos(entrada([linha(1)]))).error).toBe("Sua sessão expirou. Entre de novo.");
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("desfazerImportacao", () => {
  it("apaga só o lote, da família e do próprio usuário", async () => {
    estado.removidos = [{ id: "a" }, { id: "b" }];
    const r = await desfazerImportacao(IMPORT);
    expect(r).toEqual({ error: null, removidos: 2 });
    const c = estado.chamadas.find((x) => x.op === "delete")!;
    expect(c).toMatchObject({ tabela: "lancamentos", op: "delete" });
    expect(c.filtros).toEqual(
      expect.arrayContaining([["import_id", [IMPORT]], ["household_id", ["h1"]], ["created_by", ["u1"]]]),
    );
  });

  it("se alguma linha do lote já tem comprovante, não apaga (o arquivo ficaria órfão no Storage)", async () => {
    estado.comAnexo = [{ id: "a" }];
    const r = await desfazerImportacao(IMPORT);
    expect(r.error).toMatch(/comprovante/);
    expect(estado.chamadas.some((x) => x.op === "delete")).toBe(false);
    // a checagem também é só do lote, da família e do usuário
    const checagem = estado.chamadas.find((x) => x.filtros.some(([coluna]) => coluna === "anexo_path"))!;
    expect(checagem.filtros).toEqual(
      expect.arrayContaining([["import_id", [IMPORT]], ["household_id", ["h1"]], ["created_by", ["u1"]]]),
    );
  });

  it("id inválido não chega ao banco; erro do banco não vaza detalhe", async () => {
    expect((await desfazerImportacao("x")).error).toBe("Importação inválida.");
    expect(estado.chamadas).toHaveLength(0);
    estado.erroNoDelete = { code: "42501", message: "permission denied for table lancamentos" };
    expect((await desfazerImportacao(IMPORT)).error).toBe("Não foi possível desfazer a importação.");
  });
});

describe("chavesJaImportadas", () => {
  it("devolve as chaves do período, só da família", async () => {
    estado.chavesNoBanco = [{ import_chave: "a" }, { import_chave: "b" }];
    const r = await chavesJaImportadas("2026-01-01", "2026-01-31");
    expect(r).toEqual({ error: null, chaves: ["a", "b"], manuais: [] });
    const [c] = estado.chamadas;
    expect(c.filtros).toEqual(
      expect.arrayContaining([
        ["household_id", ["h1"]],
        ["created_by", ["u1"]], // só o que este usuário importou
        ["data", ["2026-01-01"]],
        ["data", ["2026-01-31"]],
      ]),
    );
  });

  it("devolve (data, valor, tipo) dos lançamentos à mão do período, de qualquer pessoa da família", async () => {
    estado.manuaisNoBanco = [{ data: "2026-01-05", valor: 42.5, tipo: "Despesa" }];
    const r = await chavesJaImportadas("2026-01-01", "2026-01-31");
    expect(r.manuais).toEqual([{ data: "2026-01-05", valor: 42.5, tipo: "Despesa" }]);
    const consulta = estado.chamadas.find((c) => c.filtros.some(([coluna, resto]) => coluna === "import_chave" && resto[0] === null))!;
    expect(consulta.filtros).toEqual(expect.arrayContaining([["household_id", ["h1"]]]));
    expect(consulta.filtros.some(([coluna]) => coluna === "created_by")).toBe(false);
  });

  it("período inválido ou invertido", async () => {
    expect((await chavesJaImportadas("x", "2026-01-31")).error).toBe("Período inválido.");
    expect((await chavesJaImportadas(5 as unknown as string, "2026-01-31")).error).toBe("Período inválido.");
    expect((await chavesJaImportadas("2026-02-01", "2026-01-31")).error).toBe("Período inválido.");
    expect(estado.chamadas).toHaveLength(0);
  });

  it("antes da 0015 diz o que falta", async () => {
    estado.erroNaLeituraDeChaves = { code: "42703", message: "column lancamentos.import_chave does not exist" };
    const r = await chavesJaImportadas("2026-01-01", "2026-01-31");
    expect(r.error).toMatch(/0015/);
    expect(r.chaves).toEqual([]);
  });
});
