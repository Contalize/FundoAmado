import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  tabelas: {} as Record<string, { data?: unknown; error?: Erro | null }>,
  insertErros: [] as (Erro | null)[], // um por insert, na ordem
  inserts: [] as { tabela: string; linha: Record<string, unknown> }[],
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
      let linha: Record<string, unknown> = {};
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              if (ehInsert) {
                estado.inserts.push({ tabela, linha });
                return Promise.resolve({ data: null, error: estado.insertErros.shift() ?? null }).then(ok, ko);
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
          return () => proxy; // select, eq, gte, lt, not, returns, maybeSingle…
        },
      });
      return proxy;
    },
  }),
}));

import {
  criarProvisao,
  criarRecorrente,
  desfazerFixoDoMes,
  excluirProvisao,
  excluirRecorrente,
  lancarFixosSozinhos,
  lancarTodosRecorrentes,
} from "./actions";

const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
const ausente: Erro = { code: "PGRST205", message: "Could not find the table 'public.recorrentes_pulados'" };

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

const despesa = (recorrente_id: string | null, descricao: string, categoria_id: string, valor: number) => ({
  recorrente_id,
  descricao,
  categoria_id,
  valor,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-13T15:00:00Z")); // 13/10/2026 12h em Brasília
  estado.ctx = ctx;
  estado.tabelas = {};
  estado.insertErros = [];
  estado.inserts = [];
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
    const r = await lancarFixosSozinhos();
    expect(r).toEqual({ lancados: 2, ativo: true, erro: false });
    const porId = Object.fromEntries(estado.inserts.map((i) => [i.linha.recorrente_id as string, i.linha]));
    expect(Object.keys(porId).sort()).toEqual(["a", "c"]); // b: cedo; d: venceu ontem
    expect(porId.a).toMatchObject({ data: "2026-10-15", status_pagamento: "A Pagar", created_by: "u1", household_id: "h1" });
    expect(porId.c).toMatchObject({ data: "2026-10-10", status_pagamento: "Pago" });
  });

  it("respeita o que foi pulado e o que já foi lançado no mês", async () => {
    estado.tabelas.recorrentes = { data: [fixo("a", 15, "Boleto"), fixo("e", 16, "Boleto"), fixo("g", 17, "Boleto")] };
    estado.tabelas.recorrentes_pulados = { data: [{ recorrente_id: "a" }] };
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

  it("um fixo que falha não trava os outros: o lote segue e o erro é devolvido no fim", async () => {
    estado.tabelas.recorrentes = { data: [fixo("a", 15, "Boleto"), fixo("e", 16, "Boleto"), fixo("g", 17, "Boleto")] };
    estado.insertErros = [{ code: "XX000", message: "queda" }];
    const r = await lancarFixosSozinhos();
    expect(r).toEqual({ lancados: 2, ativo: true, erro: true });
    expect(estado.inserts).toHaveLength(3);
  });

  it("falha ao ler os fixos devolve erro, sem lançar nada", async () => {
    estado.tabelas.recorrentes = { data: null, error: { code: "57014", message: "timeout" } };
    expect(await lancarFixosSozinhos()).toEqual({ lancados: 0, ativo: true, erro: true });
    expect(estado.inserts).toEqual([]);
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
