import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };
type Resultado = { data: unknown; error: Erro | null };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  leitura: { data: [], error: null } as Resultado, // resultado de um select
  escrita: { data: [{ id: "x" }], error: null } as Resultado, // insert / update / delete
  chamadas: [] as { tabela: string; op: string; arg: unknown; filtros: [string, unknown[]][] }[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      const chamada = { tabela, op: "select", arg: undefined as unknown, filtros: [] as [string, unknown[]][] };
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              estado.chamadas.push(chamada);
              return Promise.resolve(chamada.op === "select" ? estado.leitura : estado.escrita).then(ok, ko);
            };
          }
          if (prop === "insert" || prop === "update") {
            return (arg: unknown) => {
              chamada.op = prop;
              chamada.arg = arg;
              return proxy;
            };
          }
          if (prop === "delete") {
            return () => {
              chamada.op = "delete";
              return proxy;
            };
          }
          if (prop === "eq" || prop === "is" || prop === "not") {
            return (coluna: string, ...resto: unknown[]) => {
              chamada.filtros.push([coluna, resto]);
              return proxy;
            };
          }
          return () => proxy; // select, returns…
        },
      });
      return proxy;
    },
  }),
}));

import {
  adicionarItem,
  alternarItem,
  criarLista,
  excluirItem,
  excluirLista,
  fecharCompra,
  limparComprados,
} from "./actions";

const LISTA = "11111111-1111-4111-8111-111111111111";
const ITEM = "22222222-2222-4222-8222-222222222222";
const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };

const form = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
};
const gravacoes = () => estado.chamadas.filter((c) => c.op !== "select");

beforeEach(() => {
  estado.ctx = ctx;
  estado.leitura = { data: [], error: null };
  estado.escrita = { data: [{ id: "x" }], error: null };
  estado.chamadas = [];
});

describe("sem sessão", () => {
  it("nenhuma action mexe no banco", async () => {
    estado.ctx = null;
    const r = await adicionarItem(LISTA, form({ nome: "Leite" }));
    expect(r.error).toBe("Sessão inválida.");
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("criarLista", () => {
  it("grava a família e o autor do contexto, não do formulário", async () => {
    const r = await criarLista(form({ nome: " Mercado ", household_id: "outra", created_by: "outro" }));
    expect(r.error).toBeNull();
    expect(gravacoes()[0]).toMatchObject({
      tabela: "listas_compras",
      op: "insert",
      arg: { household_id: "h1", nome: "Mercado", created_by: "u1" },
    });
  });

  it("nome vazio ou grande demais", async () => {
    expect((await criarLista(form({ nome: "  " }))).error).toMatch(/1 a 60/);
    expect((await criarLista(form({ nome: "x".repeat(61) }))).error).toMatch(/1 a 60/);
    expect(gravacoes()).toHaveLength(0);
  });

  it("nome repetido vira mensagem clara", async () => {
    estado.escrita = { data: null, error: { code: "23505", message: "duplicate key" } };
    expect((await criarLista(form({ nome: "Mercado" }))).error).toBe("Já existe uma lista com esse nome.");
  });

  it("outro erro do banco não vaza detalhe", async () => {
    estado.escrita = { data: null, error: { code: "42501", message: "permission denied for table x" } };
    expect((await criarLista(form({ nome: "Mercado" }))).error).toBe("Não foi possível criar a lista.");
  });
});

describe("adicionarItem", () => {
  it("sugere a seção pelo nome e escopa pela família do contexto", async () => {
    const r = await adicionarItem(LISTA, form({ nome: "Leite", quantidade: "2" }));
    expect(r.error).toBeNull();
    expect(gravacoes()[0]).toMatchObject({
      tabela: "itens_compra",
      op: "insert",
      arg: {
        household_id: "h1",
        lista_id: LISTA,
        nome: "Leite",
        quantidade: "2",
        secao: "Frios e laticínios",
        created_by: "u1",
      },
    });
    // a leitura anterior (checar duplicado) também fica na família e na lista
    expect(estado.chamadas[0].filtros).toEqual(
      expect.arrayContaining([["household_id", ["h1"]], ["lista_id", [LISTA]]]),
    );
  });

  it("usa a seção escolhida quando é válida e ignora lixo", async () => {
    await adicionarItem(LISTA, form({ nome: "Leite", secao: "Bebidas" }));
    expect(gravacoes()[0].arg).toMatchObject({ secao: "Bebidas" });

    estado.chamadas = [];
    await adicionarItem(LISTA, form({ nome: "Leite", secao: "Inventada" }));
    expect(gravacoes()[0].arg).toMatchObject({ secao: "Frios e laticínios" });
  });

  it("quantidade vazia vira null", async () => {
    await adicionarItem(LISTA, form({ nome: "Sal", quantidade: "  " }));
    expect(gravacoes()[0].arg).toMatchObject({ quantidade: null });
  });

  it("não repete o que já está na lista, mesmo com acento ou caixa diferentes", async () => {
    estado.leitura = { data: [{ nome: "Água Sanitária" }], error: null };
    const r = await adicionarItem(LISTA, form({ nome: "agua sanitaria" }));
    expect(r.error).toBe('"agua sanitaria" já está na lista.');
    expect(gravacoes()).toHaveLength(0);
  });

  it("valida lista, nome e quantidade antes de ir ao banco", async () => {
    expect((await adicionarItem("nao-e-uuid", form({ nome: "Leite" }))).error).toBe("Lista inválida.");
    expect((await adicionarItem(LISTA, form({ nome: "" }))).error).toMatch(/1 a 80/);
    expect((await adicionarItem(LISTA, form({ nome: "x".repeat(81) }))).error).toMatch(/1 a 80/);
    expect((await adicionarItem(LISTA, form({ nome: "Leite", quantidade: "x".repeat(31) }))).error).toMatch(/30/);
    expect(estado.chamadas).toHaveLength(0);
  });

  it("falha na leitura não grava", async () => {
    estado.leitura = { data: null, error: { code: "PGRST205", message: "no table" } };
    const r = await adicionarItem(LISTA, form({ nome: "Leite" }));
    expect(r.error).toBe("Não foi possível adicionar o item.");
    expect(gravacoes()).toHaveLength(0);
  });
});

describe("alternarItem", () => {
  it("marca com data e só em item da família que não foi arquivado", async () => {
    const r = await alternarItem(ITEM, true);
    expect(r.error).toBeNull();
    const [c] = gravacoes();
    expect(c).toMatchObject({ tabela: "itens_compra", op: "update" });
    expect((c.arg as { comprado_em: string }).comprado_em).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(c.filtros).toEqual(
      expect.arrayContaining([["id", [ITEM]], ["household_id", ["h1"]], ["arquivado_em", [null]]]),
    );
  });

  it("desmarcar volta a nulo", async () => {
    await alternarItem(ITEM, false);
    expect(gravacoes()[0].arg).toEqual({ comprado_em: null });
  });

  it("item inexistente ou arquivado avisa para recarregar", async () => {
    estado.escrita = { data: [], error: null };
    expect((await alternarItem(ITEM, true)).error).toMatch(/Recarregue/);
  });

  it("id ou valor inválido não chega ao banco", async () => {
    expect((await alternarItem("x", true)).error).toBe("Item inválido.");
    expect((await alternarItem(ITEM, "sim" as unknown as boolean)).error).toBe("Item inválido.");
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("excluirItem e excluirLista", () => {
  it("apagam só dentro da família", async () => {
    await excluirItem(ITEM);
    await excluirLista(LISTA);
    const [item, lista] = gravacoes();
    expect(item).toMatchObject({ tabela: "itens_compra", op: "delete" });
    expect(lista).toMatchObject({ tabela: "listas_compras", op: "delete" });
    expect(item.filtros).toEqual(expect.arrayContaining([["household_id", ["h1"]]]));
    expect(lista.filtros).toEqual(expect.arrayContaining([["household_id", ["h1"]]]));
  });

  it("id inválido não chega ao banco", async () => {
    expect((await excluirItem("x")).error).toBe("Item inválido.");
    expect((await excluirLista("x")).error).toBe("Lista inválida.");
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("limparComprados", () => {
  it("arquiva (não apaga) só os comprados da lista, na família", async () => {
    const r = await limparComprados(LISTA);
    expect(r.error).toBeNull();
    const [c] = gravacoes();
    expect(c).toMatchObject({ tabela: "itens_compra", op: "update" });
    expect(Object.keys(c.arg as object)).toEqual(["arquivado_em"]);
    expect(c.filtros).toEqual(
      expect.arrayContaining([
        ["household_id", ["h1"]],
        ["lista_id", [LISTA]],
        ["comprado_em", ["is", null]],
        ["arquivado_em", [null]],
      ]),
    );
  });

  it("lista inválida", async () => {
    expect((await limparComprados("x")).error).toBe("Lista inválida.");
  });
});

describe("fecharCompra", () => {
  it("arquiva os comprados e leva ao lançamento da compra", async () => {
    await expect(fecharCompra(LISTA)).rejects.toThrow(`REDIRECT /lancamentos/novo?compra=${LISTA}`);
    const [c] = gravacoes();
    expect(c).toMatchObject({ tabela: "itens_compra", op: "update" });
    expect(Object.keys(c.arg as object)).toEqual(["arquivado_em"]);
    expect(c.filtros).toEqual(
      expect.arrayContaining([
        ["household_id", ["h1"]],
        ["lista_id", [LISTA]],
        ["comprado_em", ["is", null]],
      ]),
    );
  });

  it("se não conseguir arquivar, não segue para o lançamento", async () => {
    estado.escrita = { data: null, error: { code: "42501", message: "permission denied" } };
    expect((await fecharCompra(LISTA)).error).toBe("Não foi possível fechar a compra.");
  });

  it("lista inválida não chega ao banco nem redireciona", async () => {
    expect((await fecharCompra("x")).error).toBe("Lista inválida.");
    expect(estado.chamadas).toHaveLength(0);
  });
});
