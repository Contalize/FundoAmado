import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };
type Resultado = { data: unknown; error: Erro | null };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  leitura: { data: [], error: null } as Resultado, // resultado de um select (padrão)
  leituras: {} as Record<string, Resultado>, // resultado de um select específico, pelas colunas pedidas
  escrita: { data: [{ id: "x" }], error: null } as Resultado, // insert / update / delete
  escritasEmOrdem: [] as Resultado[], // quando preenchida, cada escrita consome a próxima (antes de cair em `escrita`)
  chamadas: [] as { tabela: string; op: string; arg: unknown; opcoes?: unknown; colunas: string; filtros: [string, unknown[]][] }[],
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
      const chamada = {
        tabela,
        op: "select",
        arg: undefined as unknown,
        opcoes: undefined as unknown,
        colunas: "",
        filtros: [] as [string, unknown[]][],
      };
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              estado.chamadas.push(chamada);
              const resultado =
                chamada.op === "select"
                  ? (estado.leituras[chamada.colunas] ?? estado.leitura)
                  : (estado.escritasEmOrdem.shift() ?? estado.escrita);
              return Promise.resolve(resultado).then(ok, ko);
            };
          }
          if (prop === "insert" || prop === "update" || prop === "upsert") {
            return (arg: unknown, opcoes?: unknown) => {
              chamada.op = prop;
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
          if (prop === "eq" || prop === "is" || prop === "not" || prop === "neq" || prop === "in") {
            return (coluna: string, ...resto: unknown[]) => {
              chamada.filtros.push([coluna, resto]);
              return proxy;
            };
          }
          if (prop === "select") {
            return (colunas: string) => {
              chamada.colunas = colunas;
              return proxy;
            };
          }
          return () => proxy; // returns, order, limit…
        },
      });
      return proxy;
    },
  }),
}));

import {
  adicionarItem,
  alternarItem,
  biparNoCarrinho,
  criarLista,
  editarItem,
  excluirItem,
  excluirLista,
  atualizarPrecoQuantidade,
  finalizarCompraNoMercado,
  limparComprados,
  processarCupomAutomatico,
  repetirUltimaCompra,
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
const inserido = () => (gravacoes()[0].arg as Record<string, unknown>[])[0];

beforeEach(() => {
  estado.ctx = ctx;
  estado.leitura = { data: [], error: null };
  estado.leituras = {};
  estado.escrita = { data: [{ id: "x" }], error: null };
  estado.escritasEmOrdem = [];
  estado.chamadas = [];
});

describe("sem sessão", () => {
  it("nenhuma action mexe no banco", async () => {
    estado.ctx = null;
    const r = await adicionarItem(LISTA, form({ nome: "Leite" }));
    expect(r.error).toBe("Sua sessão expirou. Entre de novo.");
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

  describe("quem vê", () => {
    const trio = { ...ctx, members: [{ id: "m1" }, { id: "m2" }, { id: "m3" }] };
    const comQuemVe = (...com: string[]) => {
      const f = form({ nome: "Presente", quem_ve: "1" });
      com.forEach((id) => f.append("com", id));
      return f;
    };

    it("sozinho na família: a lista é da família (null), mesmo que o formulário mande pessoas", async () => {
      await criarLista(comQuemVe("m2"));
      expect(gravacoes()[0].arg).toMatchObject({ compartilhada_com: null });
    });

    it("todas as outras pessoas marcadas: família inteira (null)", async () => {
      estado.ctx = trio;
      await criarLista(comQuemVe("m2", "m3"));
      expect(gravacoes()[0].arg).toMatchObject({ compartilhada_com: null });
    });

    it("só algumas marcadas: grava os ids; nenhuma: só o criador", async () => {
      estado.ctx = trio;
      await criarLista(comQuemVe("m2"));
      expect(gravacoes()[0].arg).toMatchObject({ compartilhada_com: ["m2"] });
      estado.chamadas = [];
      await criarLista(comQuemVe());
      expect(gravacoes()[0].arg).toMatchObject({ compartilhada_com: [] });
    });

    it("com uma só outra pessoa: a caixa 'Só eu vejo' marcada grava só o criador; desmarcada, a família", async () => {
      estado.ctx = { ...ctx, members: [{ id: "m1" }, { id: "m2" }] };
      const f = form({ nome: "Presente", so_eu: "on" });
      await criarLista(f);
      expect(gravacoes()[0].arg).toMatchObject({ compartilhada_com: [] });
      estado.chamadas = [];
      await criarLista(form({ nome: "Mercado" }));
      expect(gravacoes()[0].arg).toMatchObject({ compartilhada_com: null });
    });

    it("formulário antigo (sem quem_ve) nunca cria lista privada sem querer", async () => {
      estado.ctx = trio;
      await criarLista(form({ nome: "Mercado" }));
      expect(gravacoes()[0].arg).toMatchObject({ compartilhada_com: null });
    });

    it("id desconhecido ou o próprio id é recusado sem gravar", async () => {
      estado.ctx = trio;
      expect((await criarLista(comQuemVe("m9"))).error).toBe("Pessoa inválida.");
      expect((await criarLista(comQuemVe("m1"))).error).toBe("Pessoa inválida.");
      expect(gravacoes()).toHaveLength(0);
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
      arg: [
        {
          household_id: "h1",
          lista_id: LISTA,
          nome: "Leite",
          quantidade: "2",
          secao: "Frios e laticínios",
          created_by: "u1",
        },
      ],
    });
    // a leitura anterior (checar duplicado) também fica na família e na lista
    expect(estado.chamadas[0].filtros).toEqual(
      expect.arrayContaining([["household_id", ["h1"]], ["lista_id", [LISTA]]]),
    );
  });

  it("usa a seção escolhida quando é válida e ignora lixo", async () => {
    await adicionarItem(LISTA, form({ nome: "Leite", secao: "Bebidas" }));
    expect(gravacoes()[0].arg).toMatchObject([{ secao: "Bebidas" }]);

    estado.chamadas = [];
    await adicionarItem(LISTA, form({ nome: "Leite", secao: "Inventada" }));
    expect(gravacoes()[0].arg).toMatchObject([{ secao: "Frios e laticínios" }]);
  });

  it("quantidade vazia vira null", async () => {
    await adicionarItem(LISTA, form({ nome: "Sal", quantidade: "  " }));
    expect(gravacoes()[0].arg).toMatchObject([{ quantidade: null }]);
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

describe("adicionarItem — vários de uma vez", () => {
  it("um insert só, cada item com a sua seção", async () => {
    const r = await adicionarItem(LISTA, form({ nome: "Leite, pão\n- arroz" }));
    expect(r.error).toBeNull();
    expect(gravacoes()).toHaveLength(1);
    expect(gravacoes()[0].arg).toMatchObject([
      { nome: "Leite", secao: "Frios e laticínios", household_id: "h1", created_by: "u1" },
      { nome: "pão", secao: "Padaria" },
      { nome: "arroz", secao: "Mercearia" },
    ]);
  });

  it("pula o que já está na lista e o que se repete no texto", async () => {
    estado.leitura = { data: [{ nome: "Leite" }], error: null };
    await adicionarItem(LISTA, form({ nome: "leite, Ovos, ovos, sal" }));
    expect((gravacoes()[0].arg as { nome: string }[]).map((i) => i.nome)).toEqual(["Ovos", "sal"]);
  });

  it("todos já na lista: avisa e não grava", async () => {
    estado.leitura = { data: [{ nome: "Leite" }, { nome: "Pão" }], error: null };
    expect((await adicionarItem(LISTA, form({ nome: "leite, pao" }))).error).toBe("Esses itens já estão na lista.");
    expect(gravacoes()).toHaveLength(0);
  });

  it("quantidade, preço ou seção com vários itens barra antes do banco", async () => {
    for (const extra of [{ quantidade: "2" }, { preco: "5" }, { secao: "Bebidas" }] as Record<string, string>[]) {
      expect((await adicionarItem(LISTA, form({ nome: "leite, pão", ...extra }))).error).toMatch(/um item de cada vez/);
    }
    expect(estado.chamadas).toHaveLength(0);
  });

  it("item grande demais no meio ou mais de 100 itens barram antes do banco", async () => {
    expect((await adicionarItem(LISTA, form({ nome: `leite, ${"x".repeat(81)}` }))).error).toMatch(/1 a 80/);
    expect((await adicionarItem(LISTA, form({ nome: Array.from({ length: 101 }, (_, i) => `i${i}`).join(",") }))).error).toMatch(/100/);
    expect(estado.chamadas).toHaveLength(0);
  });

  it("último preço conhecido de cada item", async () => {
    estado.leituras["nome, preco"] = { data: [{ nome: "Café", preco: 18.9 }], error: null };
    await adicionarItem(LISTA, form({ nome: "café, sal" }));
    const [cafe, sal] = gravacoes()[0].arg as Record<string, unknown>[];
    expect(cafe).toMatchObject({ preco: 18.9 });
    expect(sal).not.toHaveProperty("preco");
  });
});

describe("adicionarItem — preço", () => {
  it("grava o preço informado (aceita vírgula)", async () => {
    await adicionarItem(LISTA, form({ nome: "Café", preco: "18,90" }));
    expect(gravacoes()[0].arg).toMatchObject([{ preco: 18.9 }]);
  });

  it("preço inválido barra antes do banco", async () => {
    // "0.004" e "999999.999" passam em Number() mas arredondam para 0 e 1.000.000: também são inválidos
    for (const ruim of ["abc", "0", "-3", "1000000", "0.004", "999999.999"]) {
      expect((await adicionarItem(LISTA, form({ nome: "Café", preco: ruim }))).error).toBe("Preço inválido.");
    }
    expect(estado.chamadas).toHaveLength(0);
  });

  it("sem preço informado, usa o último preço conhecido do item (outra grafia vale)", async () => {
    estado.leituras["nome, preco"] = { data: [{ nome: "CAFE", preco: 18.9 }, { nome: "Leite", preco: 5 }], error: null };
    await adicionarItem(LISTA, form({ nome: "Café" }));
    expect(gravacoes()[0].arg).toMatchObject([{ preco: 18.9 }]);
  });

  it("o preço informado vale mais que o histórico", async () => {
    estado.leituras["nome, preco"] = { data: [{ nome: "Café", preco: 18.9 }], error: null };
    await adicionarItem(LISTA, form({ nome: "Café", preco: "20" }));
    expect(gravacoes()[0].arg).toMatchObject([{ preco: 20 }]);
  });

  it("sem histórico, o insert nem manda a coluna preco", async () => {
    await adicionarItem(LISTA, form({ nome: "Café" }));
    expect(inserido()).not.toHaveProperty("preco");
  });

  it("falha ao ler o histórico (ex.: antes da 0013) não impede de adicionar", async () => {
    estado.leituras["nome, preco"] = { data: null, error: { code: "42703", message: "column preco does not exist" } };
    const r = await adicionarItem(LISTA, form({ nome: "Café" }));
    expect(r.error).toBeNull();
    expect(inserido()).not.toHaveProperty("preco");
  });
});

describe("editarItem", () => {
  const preparar = () => {
    estado.leituras["lista_id"] = { data: { lista_id: LISTA }, error: null };
    estado.leituras["nome"] = { data: [{ nome: "Outro item" }], error: null };
  };

  it("corrige nome, quantidade, seção e preço, e só isso", async () => {
    preparar();
    const r = await editarItem(ITEM, form({ nome: " Leite integral ", quantidade: "2", secao: "Bebidas", preco: "6,9", lista_id: "x" }));
    expect(r.error).toBeNull();
    const [c] = gravacoes();
    expect(c).toMatchObject({
      tabela: "itens_compra",
      op: "update",
      arg: { nome: "Leite integral", quantidade: "2", secao: "Bebidas", preco: 6.9 },
    });
    expect(Object.keys(c.arg as object).sort()).toEqual(["nome", "preco", "quantidade", "secao"]);
    expect(c.filtros).toEqual(
      expect.arrayContaining([["id", [ITEM]], ["household_id", ["h1"]], ["arquivado_em", [null]]]),
    );
    // o teste de repetição olha a lista do próprio item e ignora ele mesmo
    const leituraDosOutros = estado.chamadas.find((x) => x.colunas === "nome");
    expect(leituraDosOutros?.filtros).toEqual(expect.arrayContaining([["lista_id", [LISTA]], ["id", [ITEM]]]));
  });

  it("não deixa o nome repetir outro item da lista (acento e caixa não contam)", async () => {
    preparar();
    estado.leituras["nome"] = { data: [{ nome: "Água Sanitária" }], error: null };
    const r = await editarItem(ITEM, form({ nome: "agua sanitaria", secao: "Limpeza" }));
    expect(r.error).toBe('"agua sanitaria" já está na lista.');
    expect(gravacoes()).toHaveLength(0);
  });

  it("valida id, nome, quantidade e seção antes do banco", async () => {
    expect((await editarItem("x", form({ nome: "A", secao: "Outros" }))).error).toBe("Item inválido.");
    expect((await editarItem(ITEM, form({ nome: "", secao: "Outros" }))).error).toMatch(/1 a 80/);
    expect((await editarItem(ITEM, form({ nome: "A", quantidade: "x".repeat(31), secao: "Outros" }))).error).toMatch(/30/);
    expect((await editarItem(ITEM, form({ nome: "A", secao: "Inventada" }))).error).toBe("Seção inválida.");
    expect((await editarItem(ITEM, form({ nome: "A" }))).error).toBe("Seção inválida.");
    expect((await editarItem(ITEM, form({ nome: "A", secao: "Outros", preco: "0" }))).error).toBe("Preço inválido.");
    expect(estado.chamadas).toHaveLength(0);
  });

  it("preço vazio apaga o preço", async () => {
    preparar();
    await editarItem(ITEM, form({ nome: "Leite", secao: "Bebidas", preco: "" }));
    expect(gravacoes()[0].arg).toMatchObject({ preco: null });
  });

  it("item inexistente, de outra família ou arquivado avisa para recarregar", async () => {
    estado.leituras["lista_id"] = { data: null, error: null };
    const r = await editarItem(ITEM, form({ nome: "A", secao: "Outros" }));
    expect(r.error).toMatch(/Recarregue/);
    expect(gravacoes()).toHaveLength(0);
  });

  it("se o item sumiu entre a leitura e o update (outra pessoa limpou), não finge que salvou", async () => {
    preparar();
    estado.escrita = { data: [], error: null };
    const r = await editarItem(ITEM, form({ nome: "A", secao: "Outros" }));
    expect(r.error).toMatch(/Recarregue/);
  });
});

describe("repetirUltimaCompra", () => {
  const arquivado = (nome: string, em: string, extra: Record<string, unknown> = {}) => ({
    id: nome, household_id: "h1", lista_id: LISTA, nome, quantidade: null, secao: "Mercearia",
    preco: null, comprado_em: em, arquivado_em: em, created_by: "u1", created_at: em, ...extra,
  });

  it("traz de volta só a última compra, sem o que já está na lista", async () => {
    estado.leituras["*"] = {
      data: [
        arquivado("Arroz", "2026-10-23T11:05:00+00:00", { quantidade: "5 kg", preco: 27.9 }),
        arquivado("Café", "2026-10-23T11:05:00+00:00"),
        arquivado("Leite", "2026-10-23T11:05:00+00:00", { secao: "Frios e laticínios" }),
        arquivado("Sal", "2026-10-16T10:00:00+00:00"),
      ],
      error: null,
    };
    estado.leituras["nome"] = { data: [{ nome: "CAFÉ" }], error: null };
    const r = await repetirUltimaCompra(LISTA);
    expect(r.error).toBeNull();
    const [c] = gravacoes();
    expect(c).toMatchObject({ tabela: "itens_compra", op: "insert" });
    expect(c.arg).toEqual([
      { household_id: "h1", lista_id: LISTA, nome: "Arroz", quantidade: "5 kg", secao: "Mercearia", created_by: "u1", preco: 27.9 },
      { household_id: "h1", lista_id: LISTA, nome: "Leite", quantidade: null, secao: "Frios e laticínios", created_by: "u1" },
    ]);
  });

  it("sem compra anterior", async () => {
    expect((await repetirUltimaCompra(LISTA)).error).toBe("Ainda não há uma compra anterior nesta lista.");
    expect(gravacoes()).toHaveLength(0);
  });

  it("se tudo da última compra já está na lista, avisa", async () => {
    estado.leituras["*"] = { data: [arquivado("Arroz", "2026-10-23T11:05:00+00:00")], error: null };
    estado.leituras["nome"] = { data: [{ nome: "arroz" }], error: null };
    expect((await repetirUltimaCompra(LISTA)).error).toBe("Os itens da última compra já estão na lista.");
    expect(gravacoes()).toHaveLength(0);
  });

  it("lista inválida e falha de leitura não gravam", async () => {
    expect((await repetirUltimaCompra("x")).error).toBe("Lista inválida.");
    estado.leituras["*"] = { data: null, error: { code: "42501", message: "denied" } };
    expect((await repetirUltimaCompra(LISTA)).error).toBe("Não foi possível repetir a compra.");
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

describe("atualizarPrecoQuantidade", () => {
  it("atualiza quantidade e preco unitario direto do card", async () => {
    const r = await atualizarPrecoQuantidade(ITEM, form({ quantidade: "3 un", preco: "7,45" }));
    expect(r.error).toBeNull();
    expect(gravacoes()[0]).toMatchObject({
      tabela: "itens_compra",
      op: "update",
      arg: { quantidade: "3 un", preco: 7.45 },
    });
  });

  it("rejeita id ou preco invalido", async () => {
    expect((await atualizarPrecoQuantidade("x", form({ preco: "5" }))).error).toBe("Item inválido.");
    expect((await atualizarPrecoQuantidade(ITEM, form({ preco: "-1" }))).error).toBe("Preço inválido.");
  });
});

describe("finalizarCompraNoMercado", () => {
  const CAT = "33333333-3333-4333-8333-333333333333";
  const FORMA = "44444444-4444-4444-8444-444444444444";

  it("lista restrita: o gasto nasce, mas nome e preço dos itens não vão para o catálogo nem para a despensa", async () => {
    estado.leituras["nivel1"] = { data: { nivel1: "Essenciais" }, error: null };
    estado.leituras["id"] = { data: { id: FORMA }, error: null };
    estado.leituras["compartilhada_com"] = { data: { compartilhada_com: ["m2"] }, error: null };
    estado.escrita = {
      data: [{ id: ITEM, nome: "Anel", quantidade: "1 un", preco: 900, ean: "7891000100103" }],
      error: null,
    };
    const r = await finalizarCompraNoMercado(
      LISTA,
      form({ descricao: "Mercado", valor: "900,00", categoriaId: CAT, formaPagamentoId: FORMA, respType: "member", abastecerDespensa: "1" }),
    );
    expect(r.error).toBeNull();
    expect(gravacoes().map((g) => g.tabela)).toEqual(["lancamentos", "itens_compra"]);
  });

  it("lista que não deu para ler é tratada como restrita (falha fechada)", async () => {
    estado.leituras["nivel1"] = { data: { nivel1: "Essenciais" }, error: null };
    estado.leituras["id"] = { data: { id: FORMA }, error: null };
    estado.leituras["compartilhada_com"] = { data: null, error: { code: "XX000", message: "falha" } };
    estado.escrita = { data: [{ id: ITEM, nome: "Leite", quantidade: "1 un", preco: 6.5, ean: "7891000100103" }], error: null };
    await finalizarCompraNoMercado(
      LISTA,
      form({ descricao: "Mercado", valor: "6,50", categoriaId: CAT, formaPagamentoId: FORMA, respType: "casal", abastecerDespensa: "1" }),
    );
    expect(gravacoes().map((g) => g.tabela)).not.toContain("pantry_items");
    expect(gravacoes().map((g) => g.tabela)).not.toContain("products_catalog");
  });

  it("arquiva comprados, atualiza catalogo, abastece despensa e cria lancamento dividido", async () => {
    estado.leituras["nivel1"] = { data: { nivel1: "Essenciais" }, error: null };
    estado.leituras["id"] = { data: { id: FORMA }, error: null };
    estado.leituras["compartilhada_com"] = { data: { compartilhada_com: null }, error: null }; // lista da família
    estado.leituras["id, name, barcode_ean, quantity"] = { data: [], error: null };
    estado.escrita = {
      data: [{ id: ITEM, nome: "Leite", quantidade: "2 un", preco: 6.5, ean: "7891000100103" }],
      error: null,
    };

    const r = await finalizarCompraNoMercado(
      LISTA,
      form({
        descricao: "Mercado",
        valor: "13,00",
        categoriaId: CAT,
        formaPagamentoId: FORMA,
        respType: "casal",
        splitPct: "50",
        fornecedor: "Atacadão",
        abastecerDespensa: "1",
      }),
    );

    expect(r.error).toBeNull();
    const tabelasGravadas = gravacoes().map((g) => g.tabela);
    // O gasto antes de tirar os itens da lista: se ele falhar, a lista fica como estava.
    expect(tabelasGravadas).toEqual(["lancamentos", "itens_compra", "products_catalog", "pantry_items"]);
    const despensaInsert = gravacoes().find((g) => g.tabela === "pantry_items")?.arg;
    expect(despensaInsert).toMatchObject([
      {
        household_id: "h1",
        name: "Leite",
        barcode_ean: "7891000100103",
        quantity: 2,
        unit: "un",
      },
    ]);
    const lanc = gravacoes().find((g) => g.tabela === "lancamentos")?.arg;
    expect(lanc).toMatchObject({
      household_id: "h1",
      descricao: "Mercado",
      valor: 13,
      categoria_id: CAT,
      forma_pagamento_id: FORMA,
      resp_type: "casal",
      split_pct: 50,
      status_pagamento: "Pago",
      fornecedor: "Atacadão",
    });
  });

  it("gasto recusado: nenhum item sai da lista", async () => {
    estado.leituras["nivel1"] = { data: { nivel1: "Essenciais" }, error: null };
    estado.leituras["id"] = { data: { id: FORMA }, error: null };
    estado.escrita = { data: null, error: { code: "42501", message: "rls" } };
    const r = await finalizarCompraNoMercado(
      LISTA,
      form({ valor: "13,00", categoriaId: CAT, formaPagamentoId: FORMA, respType: "casal" }),
    );
    expect(r.error).toBe("Não foi possível registrar o gasto da compra.");
    expect(gravacoes().map((g) => g.tabela)).toEqual(["lancamentos"]);
  });

  it("compra já finalizada (nada para arquivar): o segundo gasto é apagado", async () => {
    estado.leituras["nivel1"] = { data: { nivel1: "Essenciais" }, error: null };
    estado.leituras["id"] = { data: { id: FORMA }, error: null };
    estado.escritasEmOrdem = [
      { data: { id: "lanc-2" }, error: null },
      { data: [], error: null },
    ];
    const r = await finalizarCompraNoMercado(
      LISTA,
      form({ valor: "13,00", categoriaId: CAT, formaPagamentoId: FORMA, respType: "casal" }),
    );
    expect(r.error).toBe("Esta compra já foi finalizada. Recarregue a página.");
    const apagado = gravacoes().find((g) => g.op === "delete");
    expect(apagado?.filtros).toContainEqual(["id", ["lanc-2"]]);
  });

  it("itens não saíram da lista: o gasto recém-gravado é apagado", async () => {
    estado.leituras["nivel1"] = { data: { nivel1: "Essenciais" }, error: null };
    estado.leituras["id"] = { data: { id: FORMA }, error: null };
    estado.escritasEmOrdem = [
      { data: { id: "lanc-1" }, error: null },
      { data: null, error: { code: "40001", message: "falhou" } },
    ];
    const r = await finalizarCompraNoMercado(
      LISTA,
      form({ valor: "13,00", categoriaId: CAT, formaPagamentoId: FORMA, respType: "casal" }),
    );
    expect(r.error).toBe("Não foi possível fechar a compra.");
    const apagado = gravacoes().find((g) => g.op === "delete");
    expect(apagado?.tabela).toBe("lancamentos");
    expect(apagado?.filtros).toContainEqual(["id", ["lanc-1"]]);
  });
});

describe("finalizarCompraNoMercado — despensa", () => {
  const CAT = "33333333-3333-4333-8333-333333333333";
  const FORMA = "44444444-4444-4444-8444-444444444444";

  it("o mesmo item duas vezes na compra soma na despensa, em vez de um gravar por cima do outro", async () => {
    estado.leituras["nivel1"] = { data: { nivel1: "Essenciais" }, error: null };
    estado.leituras["id"] = { data: { id: FORMA }, error: null };
    estado.leituras["compartilhada_com"] = { data: { compartilhada_com: null }, error: null };
    estado.leituras["id, name, barcode_ean, quantity"] = {
      data: [{ id: "p1", name: "Leite", barcode_ean: null, quantity: 1 }],
      error: null,
    };
    estado.escritasEmOrdem = [
      { data: { id: "lanc-1" }, error: null },
      {
        data: [
          { id: "a", nome: "Leite", quantidade: "2 un", preco: 5, ean: null },
          { id: "b", nome: "leite", quantidade: "3", preco: 5, ean: null },
        ],
        error: null,
      },
    ];
    const r = await finalizarCompraNoMercado(
      LISTA,
      form({ valor: "25,00", categoriaId: CAT, formaPagamentoId: FORMA, respType: "casal", abastecerDespensa: "1" }),
    );
    expect(r.error).toBeNull();
    const despensa = gravacoes().filter((g) => g.tabela === "pantry_items");
    expect(despensa).toHaveLength(1);
    expect(despensa[0]).toMatchObject({ op: "update", arg: { quantity: 6 } });
    expect(despensa[0].filtros).toContainEqual(["id", ["p1"]]);
  });

  it("despensa que falha não some calada: o gasto fica e o aviso diz o que faltou", async () => {
    estado.leituras["nivel1"] = { data: { nivel1: "Essenciais" }, error: null };
    estado.leituras["id"] = { data: { id: FORMA }, error: null };
    estado.leituras["compartilhada_com"] = { data: { compartilhada_com: null }, error: null };
    estado.leituras["id, name, barcode_ean, quantity"] = { data: null, error: { code: "42501", message: "permission denied" } };
    estado.escritasEmOrdem = [
      { data: { id: "lanc-1" }, error: null },
      { data: [{ id: "a", nome: "Leite", quantidade: "1", preco: 5, ean: null }], error: null },
    ];
    const r = await finalizarCompraNoMercado(
      LISTA,
      form({ valor: "5,00", categoriaId: CAT, formaPagamentoId: FORMA, respType: "casal", abastecerDespensa: "1" }),
    );
    expect(r.error).toBe("A compra foi lançada, mas a despensa e o catálogo não foram atualizados.");
    expect(gravacoes().some((g) => g.op === "delete")).toBe(false);
  });
});

describe("processarCupomAutomatico", () => {
  const CHAVE = "43261112345678000190650010000012341000012345";
  const V1 = `https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx?chNFe=${CHAVE}&nVersao=100&tpAmb=1&vNF=142.80&cHashQRCode=ABC`;
  const V2 = `https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=${CHAVE}|2|1|1|ABCDEF0123`;
  const leite = { id: "i1", nome: "Leite", quantidade: "2 un", preco: 6.5, ean: "7891000100103", comprado_em: "2026-11-19T10:00:00Z" };
  const pao = { id: "i2", nome: "Pão", quantidade: null, preco: 10, ean: null, comprado_em: "2026-11-19T10:00:00Z" };

  beforeEach(() => {
    estado.leituras["id, nome, nivel1"] = { data: [{ id: "cat-merc", nome: "Supermercado", nivel1: "Essenciais" }], error: null };
    estado.leituras["id, nome"] = { data: [{ id: "f-pix", nome: "Pix" }], error: null };
    estado.leituras["id, nome, compartilhada_com"] = { data: [{ id: LISTA, nome: "Mercado", compartilhada_com: null }], error: null };
    estado.leituras["*"] = { data: [leite, pao], error: null };
    estado.leituras["id, name, barcode_ean, quantity"] = { data: [], error: null };
  });
  const lancamento = () =>
    gravacoes().find((g) => g.tabela === "lancamentos" && g.op === "insert")?.arg as Record<string, unknown>;

  it("QR v1: o valor é o vNF da nota, não a soma da lista; a chave vai em import_chave", async () => {
    estado.escritasEmOrdem = [{ data: { id: "lanc-1" }, error: null }, { data: [{ id: "i1" }, { id: "i2" }], error: null }];
    const r = await processarCupomAutomatico(V1, LISTA);
    expect(r).toMatchObject({ error: null, lancamentoId: "lanc-1", valor: 142.8 });
    expect(lancamento()).toMatchObject({ valor: 142.8, import_chave: `nfce:${CHAVE}`, household_id: "h1", created_by: "u1" });
  });

  it("lê e arquiva só o que está no carrinho; a despensa recebe só o que saiu da lista", async () => {
    estado.leituras["*"] = { data: [leite], error: null };
    estado.escritasEmOrdem = [{ data: { id: "lanc-1" }, error: null }, { data: [{ id: "i1" }], error: null }];
    await processarCupomAutomatico(V1, LISTA);
    const leitura = estado.chamadas.find((c) => c.colunas === "*")!;
    expect(leitura.filtros).toEqual(expect.arrayContaining([["comprado_em", ["is", null]], ["arquivado_em", [null]]]));
    const arquivo = gravacoes().find((g) => g.tabela === "itens_compra")!;
    expect(Object.keys(arquivo.arg as object)).toEqual(["arquivado_em"]);
    expect(arquivo.filtros).toEqual(
      expect.arrayContaining([
        ["id", [["i1"]]],
        ["comprado_em", ["is", null]],
        ["arquivado_em", [null]],
        ["household_id", ["h1"]],
      ]),
    );
    const despensa = gravacoes().find((g) => g.tabela === "pantry_items")!;
    expect(despensa.arg).toEqual([expect.objectContaining({ name: "Leite", quantity: 2 })]);
  });

  it("sem vNF (QR v2): lança a soma do carrinho, com a quantidade, quando todos os itens têm preço", async () => {
    estado.escritasEmOrdem = [{ data: { id: "lanc-1" }, error: null }, { data: [{ id: "i1" }, { id: "i2" }], error: null }];
    const r = await processarCupomAutomatico(V2, LISTA);
    expect(r).toMatchObject({ error: null, valor: 23 });
  });

  it("sem vNF e com item sem preço: pede o valor antes de gravar qualquer coisa", async () => {
    estado.leituras["*"] = { data: [leite, { ...pao, preco: null }], error: null };
    const r = await processarCupomAutomatico(V2, LISTA);
    expect(r.error).toMatch(/Informe o valor/);
    expect(gravacoes()).toEqual([]);
  });

  it("lista informada e não encontrada: recusa, sem cair na primeira lista", async () => {
    const OUTRA = "99999999-9999-4999-8999-999999999999";
    expect((await processarCupomAutomatico(V1, OUTRA)).error).toBe("Lista inválida.");
    expect((await processarCupomAutomatico(V1, "x")).error).toBe("Lista inválida.");
    expect(gravacoes()).toEqual([]);
  });

  it("o mesmo cupom de novo: o índice único da chave barra e a mensagem diz", async () => {
    estado.escritasEmOrdem = [{ data: null, error: { code: "23505", message: "duplicate key" } }];
    const r = await processarCupomAutomatico(V1, LISTA);
    expect(r.error).toBe("Esse cupom já foi lançado.");
    expect(gravacoes().map((g) => g.tabela)).toEqual(["lancamentos"]);
  });

  it("nada saiu da lista (o outro finalizou junto): o gasto recém-gravado é apagado", async () => {
    estado.escritasEmOrdem = [{ data: { id: "lanc-9" }, error: null }, { data: [], error: null }];
    const r = await processarCupomAutomatico(V1, LISTA);
    expect(r.error).toBe("Esta compra já foi finalizada. Recarregue a página.");
    const apagado = gravacoes().find((g) => g.op === "delete");
    expect(apagado?.tabela).toBe("lancamentos");
    expect(apagado?.filtros).toContainEqual(["id", ["lanc-9"]]);
  });

  it("itens da nota (XML) entram no catálogo sem upsert sobre colunas sem permissão", async () => {
    estado.leituras["*"] = { data: [], error: null };
    estado.escritasEmOrdem = [{ data: { id: "lanc-1" }, error: null }];
    const xml =
      `<nfeProc><infNFe Id="NFe${CHAVE}"><emit><xNome>Mercado Bom</xNome></emit>` +
      "<det><prod><cEAN>7891000100103</cEAN><xProd>LEITE</xProd><qCom>2</qCom><uCom>UN</uCom><vUnCom>6.50</vUnCom></prod></det>" +
      "<vNF>13.00</vNF></infNFe></nfeProc>";
    const r = await processarCupomAutomatico(xml);
    expect(r.error).toBeNull();
    const novo = gravacoes().find((g) => g.tabela === "products_catalog" && g.op === "upsert")!;
    expect(novo.opcoes).toEqual({ onConflict: "household_id,barcode_ean", ignoreDuplicates: true });
    const atualiza = gravacoes().find((g) => g.tabela === "products_catalog" && g.op === "update")!;
    const permitidas = ["name", "brand", "category", "image_url", "unit", "last_paid_price", "last_market_name", "updated_at"];
    expect(Object.keys(atualiza.arg as object).every((k) => permitidas.includes(k))).toBe(true);
    expect(atualiza.arg).toMatchObject({ last_paid_price: 6.5, name: "LEITE", last_market_name: "Mercado Bom" });
  });

  it("QR sem a chave de acesso: recusa, porque não há como saber se já foi lançado", async () => {
    // O parser dá o QR por válido quando acha só o valor (59.90), sem os 44 dígitos.
    const semChave = "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=abc|2|1|1|59.90";
    const r = await processarCupomAutomatico(semChave, LISTA);
    expect(r.error).toMatch(/chave de acesso/);
    expect(gravacoes()).toEqual([]);
  });

  it("o insert não devolve linha nem erro: mensagem, sem estourar", async () => {
    estado.escritasEmOrdem = [{ data: null, error: null }];
    const r = await processarCupomAutomatico(V1, LISTA);
    expect(r.error).toBe("Não foi possível lançar o cupom fiscal.");
  });

  it("sem sessão: nada no banco", async () => {
    estado.ctx = null;
    expect((await processarCupomAutomatico(V1, LISTA)).error).toBe("Sua sessão expirou. Entre de novo.");
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("biparNoCarrinho: quantidade", () => {
  const EAN = "7891000100103";
  const bipe = (extra: Record<string, string>) => form({ ean: EAN, nome: "Leite 1L", preco: "5,90", ...extra });

  it("item novo com quantidade 3: grava '3' e o preço da unidade", async () => {
    const r = await biparNoCarrinho(LISTA, bipe({ qtd: "3" }));
    expect(r.error).toBeNull();
    expect(gravacoes()[0].arg).toMatchObject({ quantidade: "3", preco: 5.9, ean: EAN });
  });

  it("quantidade 1 ou vazia: item novo fica sem quantidade", async () => {
    await biparNoCarrinho(LISTA, bipe({ qtd: "1" }));
    expect(gravacoes()[0].arg).not.toHaveProperty("quantidade");
    estado.chamadas = [];
    await biparNoCarrinho(LISTA, bipe({}));
    expect(gravacoes()[0].arg).not.toHaveProperty("quantidade");
  });

  it("item que já está na lista com quantidade 1: a quantidade dele não é sobrescrita", async () => {
    estado.leituras["id, nome, ean"] = { data: [{ id: ITEM, nome: "Leite 1L", ean: null }], error: null };
    await biparNoCarrinho(LISTA, bipe({ qtd: "1" }));
    const update = gravacoes()[0];
    expect(update.op).toBe("update");
    expect(update.arg).toMatchObject({ preco: 5.9 });
    expect(update.arg).not.toHaveProperty("quantidade");
  });

  it("tamanho de embalagem não vira quantidade: '400 g' é recusado e nada é gravado", async () => {
    const r = await biparNoCarrinho(LISTA, bipe({ qtd: "400 g" }));
    expect(r.error).toMatch(/Quantidade inválida/);
    expect(gravacoes()).toHaveLength(0);
  });
});

describe("biparNoCarrinho: tamanho da embalagem (0033)", () => {
  const EAN = "7891000100103";
  const bipe = (extra: Record<string, string>) => form({ ean: EAN, nome: "Requeijão 400g", preco: "20,00", ...extra });
  const itemGravado = () => gravacoes().find((g) => g.tabela === "itens_compra")!;

  it("grava o tamanho da unidade, como digitado, no item", async () => {
    const r = await biparNoCarrinho(LISTA, bipe({ tam: "400", un: "g" }));
    expect(r.error).toBeNull();
    expect(itemGravado().arg).toMatchObject({ pack_size: 400, pack_unit: "g", preco: 20 });
  });

  it("aceita vírgula e a quantidade não mexe no tamanho: 3 potes de 1,5 kg gravam 1,5 kg", async () => {
    await biparNoCarrinho(LISTA, bipe({ tam: "1,5", un: "kg", qtd: "3" }));
    expect(itemGravado().arg).toMatchObject({ pack_size: 1.5, pack_unit: "kg", quantidade: "3" });
  });

  it("arredonda a três casas, como a coluna: 0,4 g e 1,2346 kg entram", async () => {
    await biparNoCarrinho(LISTA, bipe({ tam: "1,23456", un: "kg" }));
    expect(itemGravado().arg).toMatchObject({ pack_size: 1.235, pack_unit: "kg" });
  });

  it("multipacote: 12 rolos de 30 m grava tamanho 30 m e pacote 12 (sem multiplicar a quantidade comprada)", async () => {
    await biparNoCarrinho(LISTA, bipe({ tam: "30", un: "m", pct: "12", qtd: "2" }));
    expect(itemGravado().arg).toMatchObject({ pack_size: 30, pack_unit: "m", pack_count: 12, quantidade: "2" });
  });

  it("pacote 1 ou vazio grava pack_count nulo; pacote inválido é recusado sem gravar", async () => {
    await biparNoCarrinho(LISTA, bipe({ tam: "400", un: "g", pct: "1" }));
    expect(itemGravado().arg).toMatchObject({ pack_size: 400, pack_count: null });
    for (const pct of ["0", "1000", "2,5", "abc", "-3"]) {
      estado.chamadas = [];
      const r = await biparNoCarrinho(LISTA, bipe({ tam: "30", un: "m", pct }));
      expect(r.error).toMatch(/Unidades no pacote/);
      expect(gravacoes()).toEqual([]);
    }
  });

  it("sem tamanho: nenhuma coluna nova vai ao banco", async () => {
    await biparNoCarrinho(LISTA, bipe({}));
    expect(itemGravado().arg).not.toHaveProperty("pack_size");
    expect(itemGravado().arg).not.toHaveProperty("pack_unit");
  });

  it("tamanho sem unidade, unidade inventada ou número ruim: recusa e não grava", async () => {
    const casos: Record<string, string>[] = [{ tam: "400" }, { tam: "400", un: "mg" }, { tam: "abc", un: "g" }, { tam: "0", un: "g" }, { tam: "1.000", un: "g" }, { tam: "0,0004", un: "g" }, { tam: "9999999,9996", un: "g" }];
    for (const extra of casos) {
      estado.chamadas = [];
      const r = await biparNoCarrinho(LISTA, bipe(extra));
      expect(r.error).toBe("Tamanho da embalagem inválido.");
      expect(gravacoes()).toEqual([]);
    }
  });

  it("antes da 0033 (coluna inexistente): repete o item sem o tamanho e o bipe funciona como na Fase 1", async () => {
    estado.escritasEmOrdem = [
      { data: null, error: { code: "42703", message: 'column "pack_size" does not exist' } },
      { data: [{ id: "x" }], error: null },
    ];
    const r = await biparNoCarrinho(LISTA, bipe({ tam: "400", un: "g" }));
    expect(r.error).toBeNull();
    const itens = gravacoes().filter((g) => g.tabela === "itens_compra");
    expect(itens).toHaveLength(2);
    expect(itens[0].arg).toHaveProperty("pack_size");
    expect(itens[1].arg).not.toHaveProperty("pack_size");
  });

  it("outro erro de gravação não é engolido nem repetido", async () => {
    estado.escritasEmOrdem = [{ data: null, error: { code: "23514", message: "check violation" } }];
    const r = await biparNoCarrinho(LISTA, bipe({ tam: "400", un: "g" }));
    expect(r.error).toBeTruthy();
    expect(gravacoes().filter((g) => g.tabela === "itens_compra")).toHaveLength(1);
  });

  it("lista da família: o catálogo guarda o último tamanho como sugestão", async () => {
    estado.leituras["compartilhada_com"] = { data: { compartilhada_com: null }, error: null };
    await biparNoCarrinho(LISTA, bipe({ tam: "400", un: "g" }));
    const sugestao = gravacoes().find((g) => g.tabela === "products_catalog" && g.op === "update" && "pack_size" in (g.arg as object));
    expect(sugestao?.arg).toEqual({ pack_size: 400, pack_unit: "g", pack_count: null });
    expect(sugestao?.filtros).toEqual(expect.arrayContaining([["household_id", ["h1"]], ["barcode_ean", [EAN]]]));
  });
});
