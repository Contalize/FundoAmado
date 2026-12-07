import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  // Por tabela; "tabela:colunas" vale só para o select com essas colunas (ex.: o histórico dos fixos).
  tabelas: {} as Record<string, { data?: unknown; error?: Erro | null }>,
  insertErros: [] as (Erro | null)[], // um por insert, na ordem
  insertDados: [] as unknown[], // o `data` de cada insert (ex.: insert().select("id").single()), na ordem
  updateErros: [] as (Erro | null)[], // um por update, na ordem
  updateDados: [] as unknown[], // o `data` de cada update (padrão: uma linha atualizada)
  deleteErro: null as Erro | null,
  deleteDados: [{ id: "x" }] as unknown, // o `data` do delete com .select("id")
  deletes: [] as string[], // tabela de cada delete
  inserts: [] as { tabela: string; linha: Record<string, unknown> }[],
  updates: [] as { tabela: string; linha: Record<string, unknown> }[],
  excluidos: [] as { id: string; opcoes: unknown }[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("../lancamentos/actions", () => ({
  excluirLancamento: async (id: string, opcoes?: unknown) => {
    estado.excluidos.push({ id, opcoes });
    return { error: null };
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      let ehInsert = false;
      let ehUpdate = false;
      let ehDelete = false;
      let linha: Record<string, unknown> = {};
      let colunas = "";
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              if (ehInsert) {
                estado.inserts.push({ tabela, linha });
                return Promise.resolve({
                  data: estado.insertDados.shift() ?? null,
                  error: estado.insertErros.shift() ?? null,
                }).then(ok, ko);
              }
              if (ehUpdate) {
                estado.updates.push({ tabela, linha });
                return Promise.resolve({
                  data: estado.updateDados.length > 0 ? estado.updateDados.shift() : [{ id: "x" }],
                  error: estado.updateErros.shift() ?? null,
                }).then(ok, ko);
              }
              if (ehDelete) {
                estado.deletes.push(tabela);
                return Promise.resolve({ data: estado.deleteDados, error: estado.deleteErro }).then(ok, ko);
              }
              const resposta = estado.tabelas[`${tabela}:${colunas}`] ?? estado.tabelas[tabela] ?? {};
              return Promise.resolve({ error: null, data: [], ...resposta }).then(ok, ko);
            };
          }
          if (prop === "insert") {
            return (l: Record<string, unknown>) => {
              ehInsert = true;
              linha = l;
              return proxy;
            };
          }
          if (prop === "select") {
            return (c: string) => {
              colunas = c;
              return proxy;
            };
          }
          if (prop === "delete") {
            return () => {
              ehDelete = true;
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
          return () => proxy; // select, eq, gte, lt, not, returns, maybeSingle…
        },
      });
      return proxy;
    },
  }),
}));

import {
  alternarRecorrente,
  criarProvisao,
  criarRecorrente,
  desfazerFixoDoMes,
  editarRecorrente,
  excluirProvisao,
  excluirRecorrente,
  guardarNaMeta,
  lancarFixosEReceitasSozinhos,
  lancarFixosSozinhos,
  lancarTodosRecorrentes,
  marcarProvisaoPaga,
} from "./actions";

const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }, { id: "m2" }] };
const ausente: Erro = { code: "PGRST205", message: "Could not find the table 'public.recorrentes_pulados'" };
const HISTORICO = "lancamentos:recorrente_id, valor, data";

const fixo = (
  id: string,
  dia: number,
  forma: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  household_id: "h1",
  descricao: `Fixo ${id}`,
  categoria_id: `cat-${id}`,
  forma_pagamento_id: "f1",
  valor: 100 + dia,
  dia_vencimento: dia,
  resp_type: "casal",
  resp_member_id: null,
  split_pct: 50,
  conta: null,
  ativo: true,
  formas_pagamento: { nome: forma },
  ...extra,
});

const despesa = (
  recorrente_id: string | null,
  descricao: string,
  categoria_id: string,
  valor: number,
  data = "2026-10-05",
) => ({
  recorrente_id,
  descricao,
  categoria_id,
  valor,
  data,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-13T15:00:00Z")); // 13/10/2026 12h em Brasília
  estado.ctx = ctx;
  estado.tabelas = {};
  estado.insertErros = [];
  estado.insertDados = [];
  estado.updateErros = [];
  estado.updateDados = [];
  estado.deleteErro = null;
  estado.deleteDados = [{ id: "x" }];
  estado.deletes = [];
  estado.inserts = [];
  estado.updates = [];
  estado.excluidos = [];
});

describe("lancarFixosSozinhos", () => {
  it("sem sessão não faz nada", async () => {
    estado.ctx = null;
    expect(await lancarFixosSozinhos()).toEqual({ lancados: 0, ativo: false, erro: false });
  });

  it("sem a tabela de pulados (0011) o recurso fica desligado e nada é lançado", async () => {
    estado.tabelas.recorrentes = { data: [fixo("a", 15, "Boleto")] };
    estado.tabelas.recorrentes_pulados = { data: null, error: ausente };
    const r = await lancarFixosSozinhos();
    expect(r).toEqual({ lancados: 0, ativo: false, erro: false });
    expect(estado.inserts).toEqual([]);
  });

  it("lança só o que está na janela: comum a 7 dias do vencimento; débito automático depois de vencer", async () => {
    estado.tabelas.recorrentes = {
      data: [fixo("a", 15, "Boleto"), fixo("b", 28, "Boleto"), fixo("c", 10, "Débito Automático"), fixo("d", 12, "Pix")],
    };
    estado.updateDados = [[]]; // nenhum débito automático antigo esperando virar "Pago"
    const r = await lancarFixosSozinhos();
    expect(r).toEqual({ lancados: 2, ativo: true, erro: false });
    const porId = Object.fromEntries(estado.inserts.map((i) => [i.linha.recorrente_id as string, i.linha]));
    expect(Object.keys(porId).sort()).toEqual(["a", "c"]); // b: cedo; d: venceu ontem
    expect(porId.a).toMatchObject({ data: "2026-10-15", status_pagamento: "A Pagar", created_by: "u1", household_id: "h1" });
    expect(porId.c).toMatchObject({ data: "2026-10-10", status_pagamento: "Pago" });
  });

  it("respeita o que foi pulado e o que já foi lançado no mês", async () => {
    estado.tabelas.recorrentes = { data: [fixo("a", 15, "Boleto"), fixo("e", 16, "Boleto"), fixo("g", 17, "Boleto")] };
    estado.tabelas.recorrentes_pulados = { data: [{ recorrente_id: "a", competencia: "2026-10-01" }] };
    estado.tabelas.lancamentos = { data: [despesa("e", "Fixo e", "cat-e", 116)] };
    const r = await lancarFixosSozinhos();
    expect(r.lancados).toBe(1);
    expect(estado.inserts.map((i) => i.linha.recorrente_id)).toEqual(["g"]);
  });

  it("não duplica o que a pessoa já lançou à mão (mesma descrição, ou mesma categoria e valor)", async () => {
    estado.tabelas.recorrentes = {
      data: [fixo("a", 15, "Boleto"), fixo("e", 16, "Boleto"), fixo("g", 17, "Boleto")],
    };
    estado.tabelas.lancamentos = {
      data: [
        despesa(null, "fixo a", "outra", 999), // mesma descrição de "Fixo a" (caixa não conta)
        despesa(null, "Compra qualquer", "cat-e", 116), // mesma categoria e valor do "e"
      ],
    };
    const r = await lancarFixosSozinhos();
    expect(estado.inserts.map((i) => i.linha.recorrente_id)).toEqual(["g"]);
    expect(r.lancados).toBe(1);
  });

  it("fixo individual de OUTRA pessoa não é lançado, mesmo que a leitura o devolva", async () => {
    estado.tabelas.recorrentes = {
      data: [
        fixo("a", 15, "Boleto"),
        fixo("x", 15, "Boleto", { resp_type: "member", resp_member_id: "m2", split_pct: null }),
        fixo("y", 15, "Boleto", { resp_type: "member", resp_member_id: "m1", split_pct: null }),
      ],
    };
    await lancarFixosSozinhos();
    expect(estado.inserts.map((i) => i.linha.recorrente_id).sort()).toEqual(["a", "y"]);
  });

  it("corrida entre dois aparelhos (23505) não é erro: o outro já lançou", async () => {
    estado.tabelas.recorrentes = { data: [fixo("a", 15, "Boleto"), fixo("e", 16, "Boleto")] };
    estado.insertErros = [{ code: "23505", message: "duplicate key" }];
    const r = await lancarFixosSozinhos();
    expect(r).toEqual({ lancados: 1, ativo: true, erro: false });
    expect(estado.inserts).toHaveLength(2);
  });

  it("o lançamento leva o pagador do fixo; fixo sem pagador não ganha quem abriu o app", async () => {
    estado.tabelas.recorrentes = { data: [fixo("a", 15, "Boleto", { pago_por: "m2" }), fixo("e", 16, "Boleto", { pago_por: null })] };
    await lancarFixosSozinhos();
    const porId = Object.fromEntries(estado.inserts.map((i) => [i.linha.recorrente_id as string, i.linha]));
    expect(porId.a).toMatchObject({ pago_por: "m2" });
    expect(porId.e).not.toHaveProperty("pago_por");
  });

  it("o lançamento leva a conta do fixo (0035); fixo sem conta (ou banco antes dela) segue sem conta", async () => {
    estado.tabelas.recorrentes = { data: [fixo("a", 15, "Boleto", { conta_id: "k1" }), fixo("e", 16, "Boleto")] };
    await lancarFixosSozinhos();
    const porId = Object.fromEntries(estado.inserts.map((i) => [i.linha.recorrente_id as string, i.linha]));
    expect(porId.a).toMatchObject({ conta_id: "k1" });
    expect(porId.e).not.toHaveProperty("conta_id");
  });

  it("um fixo que falha não trava os outros: o lote segue e o erro é devolvido no fim", async () => {
    estado.tabelas.recorrentes = { data: [fixo("a", 15, "Boleto"), fixo("e", 16, "Boleto"), fixo("g", 17, "Boleto")] };
    estado.insertErros = [{ code: "XX000", message: "queda" }];
    const r = await lancarFixosSozinhos();
    expect(r).toEqual({ lancados: 2, ativo: true, erro: true });
    expect(estado.inserts).toHaveLength(3);
  });

  it("água e luz: o fixo que já variou entra com o valor do último mês; o estável, com o do cadastro", async () => {
    estado.tabelas.recorrentes = {
      data: [fixo("a", 15, "Boleto", { valor: 80 }), fixo("e", 16, "Boleto", { valor: 1650 }), fixo("g", 17, "Boleto")],
    };
    estado.tabelas[HISTORICO] = {
      data: [
        { recorrente_id: "a", data: "2026-09-15", valor: 95.37 },
        { recorrente_id: "a", data: "2026-08-15", valor: 87.1 },
        { recorrente_id: "e", data: "2026-09-16", valor: 1500 }, // reajuste feito no cadastro: vale 1650
        { recorrente_id: "e", data: "2026-08-16", valor: 1500 },
      ],
    };
    await lancarFixosSozinhos();
    const porId = Object.fromEntries(estado.inserts.map((i) => [i.linha.recorrente_id as string, i.linha]));
    expect(porId.a).toMatchObject({ valor: 95.37 });
    expect(porId.e).toMatchObject({ valor: 1650 });
    expect(porId.g).toMatchObject({ valor: 117 }); // sem histórico
  });

  it("falha ao ler o histórico dos fixos: nada entra e devolve erro", async () => {
    estado.tabelas.recorrentes = { data: [fixo("a", 15, "Boleto")] };
    estado.tabelas[HISTORICO] = { data: null, error: { code: "57014", message: "timeout" } };
    expect(await lancarFixosSozinhos()).toEqual({ lancados: 0, ativo: true, erro: true });
    expect(estado.inserts).toEqual([]);
  });

  it("a janela atravessa o mês: em 27/10 entra o fixo do dia 2 de novembro, conferido contra novembro (LOG-04)", async () => {
    vi.setSystemTime(new Date("2026-10-27T15:00:00Z"));
    estado.tabelas.recorrentes = { data: [fixo("a", 2, "Boleto"), fixo("e", 3, "Boleto"), fixo("g", 3, "Boleto")] };
    estado.tabelas.recorrentes_pulados = { data: [{ recorrente_id: "e", competencia: "2026-11-01" }] };
    // "g" lançado à mão em outubro não cobre o de novembro; "Fixo a" lançado à mão em novembro cobre.
    estado.tabelas.lancamentos = { data: [despesa(null, "Fixo g", "x", 1), despesa(null, "Fixo a", "x", 1, "2026-11-01")] };
    const r = await lancarFixosSozinhos();
    expect(estado.inserts.map((i) => [i.linha.recorrente_id, i.linha.data])).toEqual([["g", "2026-11-03"]]);
    expect(r).toEqual({ lancados: 1, ativo: true, erro: false });
  });

  it("débito automático lançado antes do vencimento vira Pago quando vence (LOG-08)", async () => {
    estado.tabelas.recorrentes = { data: [fixo("c", 20, "Débito Automático", { forma_pagamento_id: "f-deb" }), fixo("a", 25, "Boleto")] };
    estado.updateDados = [[{ id: "l1" }]];
    const r = await lancarFixosSozinhos();
    expect(estado.updates).toEqual([{ tabela: "lancamentos", linha: { status_pagamento: "Pago" } }]);
    expect(r).toEqual({ lancados: 1, ativo: true, erro: false });
  });

  it("falha ao ler os fixos devolve erro, sem lançar nada", async () => {
    estado.tabelas.recorrentes = { data: null, error: { code: "57014", message: "timeout" } };
    expect(await lancarFixosSozinhos()).toEqual({ lancados: 0, ativo: true, erro: true });
    expect(estado.inserts).toEqual([]);
  });
});

describe("update ou delete que não acha a linha não diz que salvou (LOG-24)", () => {
  const ID = "11111111-1111-4111-8111-111111111111";
  it("excluir fixo ou provisão que sumiu", async () => {
    estado.deleteDados = [];
    expect((await excluirRecorrente(ID)).error).toBe("Fixo não encontrado. Recarregue a página.");
    expect((await excluirProvisao(ID)).error).toBe("Provisão não encontrada. Recarregue a página.");
  });

  it("pausar fixo que sumiu, ou com valor que não é booleano", async () => {
    estado.updateDados = [[]];
    expect((await alternarRecorrente(ID, false)).error).toBe("Fixo não encontrado. Recarregue a página.");
    expect((await alternarRecorrente(ID, "false" as unknown as boolean)).error).toBe("Fixo inválido.");
  });

  it("marcar provisão paga que sumiu", async () => {
    estado.updateDados = [[]];
    expect((await marcarProvisaoPaga(ID)).error).toBe("Provisão não encontrada. Recarregue a página.");
  });
});

describe("lancarFixosEReceitasSozinhos (uma chamada só ao abrir o app)", () => {
  it("soma o que entrou dos fixos e das receitas fixas; erro de uma não apaga o resultado da outra", async () => {
    estado.tabelas.recorrentes = { data: [fixo("a", 15, "Boleto")] };
    estado.tabelas.receitas_fixas = { data: null, error: { code: "57014", message: "timeout" } };
    estado.updateDados = [[]];
    expect(await lancarFixosEReceitasSozinhos()).toEqual({ lancados: 1, ativo: true, erro: true });
  });
});

describe("criarRecorrente: janela já aberta (NAV-09)", () => {
  it("o fixo novo entra na hora, sem esperar a rotina do dia seguinte", async () => {
    estado.tabelas.categorias = { data: { id: "11111111-1111-4111-8111-111111111111" } };
    estado.tabelas.formas_pagamento = { data: { id: "22222222-2222-4222-8222-222222222222" } };
    estado.tabelas.recorrentes = { data: [fixo("novo", 15, "Boleto")] }; // o que a rotina lê depois do cadastro
    estado.updateDados = [[]];
    const fd = new FormData();
    for (const [k, v] of Object.entries({
      descricao: "Internet",
      valor: "100",
      dia: "15",
      categoriaId: "11111111-1111-4111-8111-111111111111",
      formaPagamentoId: "22222222-2222-4222-8222-222222222222",
    }))
      fd.set(k, v);
    expect((await criarRecorrente(fd)).error).toBeNull();
    expect(estado.inserts.map((i) => i.tabela)).toEqual(["recorrentes", "lancamentos"]);
    expect(estado.inserts[1].linha).toMatchObject({ recorrente_id: "novo", data: "2026-10-15" });
  });
});

describe("lancarTodosRecorrentes (botão manual)", () => {
  it("não duplica o lançado à mão, respeita pulados e fixo individual de outra pessoa; o lote segue após falha", async () => {
    estado.tabelas.recorrentes = {
      data: [
        fixo("a", 15, "Boleto"), // pulado
        fixo("b", 16, "Boleto"), // coberto por lançamento à mão
        fixo("c", 17, "Boleto"), // vai falhar
        fixo("d", 18, "Boleto"), // vai
        fixo("x", 19, "Boleto", { resp_type: "member", resp_member_id: "m2", split_pct: null }),
      ],
    };
    estado.tabelas.recorrentes_pulados = { data: [{ recorrente_id: "a" }] };
    estado.tabelas.lancamentos = { data: [despesa(null, "Fixo b", "x", 1)] };
    estado.insertErros = [{ code: "XX000", message: "queda" }];

    const r = await lancarTodosRecorrentes(10, 2026);
    expect(estado.inserts.map((i) => i.linha.recorrente_id)).toEqual(["c", "d"]);
    expect(r.error).toMatch(/lançar o fixo/i);
  });

  it("o fixo que já variou entra com o valor do último mês; sem histórico, falha antes de gravar", async () => {
    estado.tabelas.recorrentes = { data: [fixo("a", 15, "Boleto", { valor: 80 })] };
    estado.tabelas[HISTORICO] = {
      data: [
        { recorrente_id: "a", data: "2026-09-15", valor: 95.37 },
        { recorrente_id: "a", data: "2026-07-15", valor: 80 },
      ],
    };
    expect((await lancarTodosRecorrentes(10, 2026)).error).toBeNull();
    expect(estado.inserts[0].linha).toMatchObject({ recorrente_id: "a", valor: 95.37 });

    estado.inserts = [];
    estado.tabelas[HISTORICO] = { data: null, error: { code: "57014", message: "timeout" } };
    expect((await lancarTodosRecorrentes(10, 2026)).error).toMatch(/últimos valores/i);
    expect(estado.inserts).toEqual([]);
  });
});

describe("criarRecorrente", () => {
  const form = (categoriaId: string, formaId: string) => {
    const f = new FormData();
    f.set("descricao", "Aluguel");
    f.set("valor", "1500");
    f.set("dia", "5");
    f.set("categoriaId", categoriaId);
    f.set("formaPagamentoId", formaId);
    f.set("resp", "casal");
    f.set("splitPct", "50");
    return f;
  };
  const C = "22222222-2222-4222-8222-222222222222";
  const F = "33333333-3333-4333-8333-333333333333";

  it("recusa categoria ou forma que não sejam da família (a chave estrangeira aceitaria)", async () => {
    estado.tabelas.categorias = { data: null }; // maybeSingle sem linha
    expect((await criarRecorrente(form(C, F))).error).toMatch(/inválid/i);
    expect(estado.inserts).toEqual([]);
  });

  it("recusa id que não é uuid", async () => {
    expect((await criarRecorrente(form("x", F))).error).toMatch(/inválid/i);
  });

  it("cria quando categoria e forma são da família", async () => {
    estado.tabelas.categorias = { data: { id: C } };
    estado.tabelas.formas_pagamento = { data: { id: F } };
    expect((await criarRecorrente(form(C, F))).error).toBeNull();
    expect(estado.inserts.map((i) => i.tabela)).toEqual(["recorrentes"]);
  });

  it("quem paga: sem o campo, quem cadastra; com ele, o escolhido; individual, ninguém", async () => {
    estado.tabelas.categorias = { data: { id: C } };
    estado.tabelas.formas_pagamento = { data: { id: F } };
    await criarRecorrente(form(C, F));
    expect(estado.inserts[0].linha).toMatchObject({ household_id: "h1", resp_type: "casal", pago_por: "m1" });

    const outro = form(C, F);
    outro.set("pago_por", "m2");
    await criarRecorrente(outro);
    expect(estado.inserts[1].linha).toMatchObject({ pago_por: "m2" });

    const ninguem = form(C, F);
    ninguem.set("pago_por", "");
    await criarRecorrente(ninguem);
    expect(estado.inserts[2].linha).toMatchObject({ pago_por: null });

    const individual = form(C, F);
    individual.set("resp", "m1");
    individual.set("pago_por", "m2");
    await criarRecorrente(individual);
    expect(estado.inserts[3].linha).toMatchObject({ resp_type: "member", pago_por: null });
  });

  it("quem paga de fora da família: falha sem gravar", async () => {
    estado.tabelas.categorias = { data: { id: C } };
    estado.tabelas.formas_pagamento = { data: { id: F } };
    const f = form(C, F);
    f.set("pago_por", "m9");
    expect((await criarRecorrente(f)).error).toBe("Quem pagou não é da família.");
    expect(estado.inserts).toEqual([]);
  });
});

describe("editarRecorrente: quem paga", () => {
  const ID = "11111111-1111-4111-8111-111111111111";
  const C = "22222222-2222-4222-8222-222222222222";
  const F = "33333333-3333-4333-8333-333333333333";
  const form = (extra: Record<string, string> = {}) => {
    const f = new FormData();
    const campos = { descricao: "Aluguel", valor: "1500", dia: "5", categoriaId: C, formaPagamentoId: F, splitPct: "50", ...extra };
    for (const [k, v] of Object.entries(campos)) f.set(k, v);
    return f;
  };
  beforeEach(() => {
    estado.tabelas.categorias = { data: { id: C } };
    estado.tabelas.formas_pagamento = { data: { id: F } };
  });

  it("sem o campo não mexe; com ele troca ou tira", async () => {
    await editarRecorrente(ID, form());
    expect(estado.updates[0].linha).not.toHaveProperty("pago_por");

    await editarRecorrente(ID, form({ pago_por: "m2" }));
    expect(estado.updates[1].linha).toMatchObject({ pago_por: "m2" });

    await editarRecorrente(ID, form({ pago_por: "" }));
    expect(estado.updates[2].linha).toMatchObject({ pago_por: null });
  });

  it("de fora da família: falha sem gravar", async () => {
    expect((await editarRecorrente(ID, form({ pago_por: "m9" }))).error).toBe("Quem pagou não é da família.");
    expect(estado.updates).toEqual([]);
  });
});

describe("desfazerFixoDoMes", () => {
  const ID = "11111111-1111-4111-8111-111111111111";
  const lanc = (extra: Record<string, unknown> = {}) => ({
    data: { recorrente_id: "fx1", status_pagamento: "A Pagar", anexo_path: null, ...extra },
  });

  it("exclui pela mesma rota do Extrato (que lembra o pulo), só se ainda estiver a pagar", async () => {
    estado.tabelas.lancamentos = lanc();
    expect(await desfazerFixoDoMes(ID)).toEqual({ error: null });
    expect(estado.excluidos).toEqual([{ id: ID, opcoes: { soAPagar: true } }]);
    expect(estado.inserts).toEqual([]); // quem grava o pulo é excluirLancamento
  });

  it("não desfaz o que já foi pago, o que não é fixo, o que tem comprovante, nem id que não é uuid", async () => {
    estado.tabelas.lancamentos = lanc({ status_pagamento: "Pago" });
    expect((await desfazerFixoDoMes(ID)).error).toMatch(/pago/i);

    estado.tabelas.lancamentos = lanc({ recorrente_id: null });
    expect((await desfazerFixoDoMes(ID)).error).toMatch(/fixo/i);

    estado.tabelas.lancamentos = lanc({ anexo_path: "h/l/arq.jpg" });
    expect((await desfazerFixoDoMes(ID)).error).toMatch(/comprovante/i);

    estado.tabelas.lancamentos = { data: null };
    expect((await desfazerFixoDoMes(ID)).error).toMatch(/não encontrado/i);

    expect((await desfazerFixoDoMes("não-é-uuid")).error).toMatch(/inválido/i);
    expect(estado.excluidos).toEqual([]);
  });
});

describe("criarProvisao e validação de UUID em fixos/provisões", () => {
  it("barra data prevista fora de 2000–2100 e id que não é uuid", async () => {
    const f = new FormData();
    f.set("descricao", "IPVA");
    f.set("valor", "1200");
    f.set("dataPrevista", "20260-01-15");
    f.set("resp", "casal");
    f.set("splitPct", "50");
    expect((await criarProvisao(f)).error).toBe("Informe uma data entre os anos 2000 e 2100.");
    expect((await excluirRecorrente("x")).error).toBe("Fixo inválido.");
    expect((await excluirProvisao("x")).error).toBe("Provisão inválida.");
    expect(estado.inserts).toEqual([]);
  });
});

describe("guardarNaMeta", () => {
  const META = "11111111-1111-4111-8111-111111111111";
  const comMetaECadastros = () => {
    estado.tabelas = {
      metas: { data: { id: META, titulo: "Reserva", valor_atual: 100, resp_type: "casal", resp_member_id: null } },
      categorias: {
        data: [
          { id: "c-desp", nivel1: "Despesa" },
          { id: "c-inv", nivel1: "Investimento" },
        ],
      },
      formas_pagamento: {
        data: [
          { id: "f-bol", nome: "Boleto" },
          { id: "f-pix", nome: "Pix" },
        ],
      },
    };
  };

  it("lança o aporte como Despesa de Investimento (o banco não aceita outro tipo) e sobe a meta", async () => {
    comMetaECadastros();
    estado.insertDados = [{ id: "l1" }];
    expect(await guardarNaMeta(META, 50)).toEqual({ error: null });
    expect(estado.inserts).toHaveLength(1);
    expect(estado.inserts[0].tabela).toBe("lancamentos");
    expect(estado.inserts[0].linha).toMatchObject({
      tipo: "Despesa",
      categoria_id: "c-inv",
      forma_pagamento_id: "f-pix",
      valor: 50,
      meta_id: META,
      resp_type: "casal",
      split_pct: 50,
      pago_por: "m1",
      status_pagamento: "Pago",
    });
    expect(estado.updates).toEqual([{ tabela: "metas", linha: { valor_atual: 150 } }]);
  });

  it("sem categoria de Investimento recusa antes de tocar em qualquer coisa", async () => {
    comMetaECadastros();
    estado.tabelas.categorias = { data: [{ id: "c-desp", nivel1: "Despesa" }] };
    const r = await guardarNaMeta(META, 50);
    expect(r.error).toMatch(/categoria de Investimento/);
    expect(estado.inserts).toHaveLength(0);
    expect(estado.updates).toHaveLength(0);
  });

  it("lançamento recusado: a meta não sobe (tocar de novo não soma duas vezes)", async () => {
    comMetaECadastros();
    estado.insertErros = [{ code: "23514", message: "violates check constraint" }];
    const r = await guardarNaMeta(META, 50);
    expect(r.error).toBe("Não foi possível registrar o aporte.");
    expect(estado.updates).toHaveLength(0);
  });

  it("meta mudou no meio (outro aporte ao mesmo tempo): nada é sobrescrito e o lançamento sai", async () => {
    comMetaECadastros();
    estado.insertDados = [{ id: "l1" }];
    estado.updateDados = [[]]; // 0 linhas: valor_atual já não era o lido
    const r = await guardarNaMeta(META, 50);
    expect(r.error).toMatch(/A meta mudou/);
    expect(estado.deletes).toEqual(["lancamentos"]);
  });

  it("se nem o desfazer der certo, não diz que nada foi lançado", async () => {
    comMetaECadastros();
    estado.insertDados = [{ id: "l1" }];
    estado.updateErros = [{ code: "42501", message: "permission denied" }];
    estado.deleteErro = { code: "08006", message: "rede" };
    const r = await guardarNaMeta(META, 50);
    expect(r.error).toMatch(/Confira o Extrato/);
  });

  it("meta não atualizou: o lançamento do aporte é apagado", async () => {
    comMetaECadastros();
    estado.insertDados = [{ id: "l1" }];
    estado.updateErros = [{ code: "42501", message: "permission denied" }];
    const r = await guardarNaMeta(META, 50);
    expect(r.error).toMatch(/Nada foi lançado/);
    expect(estado.deletes).toEqual(["lancamentos"]);
  });
});
