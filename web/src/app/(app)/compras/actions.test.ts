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
    rpc: (funcao: string, args: unknown) => {
      estado.chamadas.push({ tabela: funcao, op: "rpc", arg: args, colunas: "", filtros: [] });
      return Promise.resolve(estado.escritasEmOrdem.shift() ?? estado.escrita);
    },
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
  anexarCupom,
  biparNoCarrinho,
  criarLista,
  desfazerCompra,
  editarItem,
  excluirItem,
  excluirLista,
  atualizarPrecoQuantidade,
  finalizarCompraNoMercado,
  lerCupom,
  limparComprados,
  processarCupomAutomatico,
  repetirUltimaCompra,
  somarAoItem,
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
    expect(r).toMatchObject({ id: "x" }); // a tela abre a lista nova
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
    estado.leituras["nome, preco, quantidade"] = { data: [{ nome: "Café", preco: 18.9 }], error: null };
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
    estado.leituras["nome, preco, quantidade"] = { data: [{ nome: "CAFE", preco: 18.9 }, { nome: "Leite", preco: 5 }], error: null };
    await adicionarItem(LISTA, form({ nome: "Café" }));
    expect(gravacoes()[0].arg).toMatchObject([{ preco: 18.9 }]);
  });

  it("o preço informado vale mais que o histórico", async () => {
    estado.leituras["nome, preco, quantidade"] = { data: [{ nome: "Café", preco: 18.9 }], error: null };
    await adicionarItem(LISTA, form({ nome: "Café", preco: "20" }));
    expect(gravacoes()[0].arg).toMatchObject([{ preco: 20 }]);
  });

  it("sem histórico, o insert nem manda a coluna preco", async () => {
    await adicionarItem(LISTA, form({ nome: "Café" }));
    expect(inserido()).not.toHaveProperty("preco");
  });

  it("falha ao ler o histórico (ex.: antes da 0013) não impede de adicionar", async () => {
    estado.leituras["nome, preco, quantidade"] = { data: null, error: { code: "42703", message: "column preco does not exist" } };
    const r = await adicionarItem(LISTA, form({ nome: "Café" }));
    expect(r.error).toBeNull();
    expect(inserido()).not.toHaveProperty("preco");
  });
});

describe("editarItem", () => {
  const preparar = () => {
    estado.leituras["lista_id, nome"] = { data: { lista_id: LISTA, nome: "Leite" }, error: null };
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

  it("bipe pela ficha: grava código e tamanho só no item aberto, sem inserir nada", async () => {
    preparar();
    estado.leituras["nome, ean"] = { data: [{ nome: "Outro item", ean: "7890000000000" }], error: null };
    const r = await editarItem(ITEM, form({ nome: "Requeijão", secao: "Outros", ean: "7891000100103", tam: "400", un: "g", pct: "1" }));
    expect(r.error).toBeNull();
    const feitas = gravacoes();
    expect(feitas).toHaveLength(1);
    expect(feitas[0]).toMatchObject({
      tabela: "itens_compra",
      op: "update",
      arg: { ean: "7891000100103", pack_size: 400, pack_unit: "g", pack_count: null },
    });
    expect(feitas[0].filtros).toEqual(expect.arrayContaining([["id", [ITEM]], ["household_id", ["h1"]]]));
  });

  it("'Não tinha' e 'Depois' tiram do carrinho; 'Comprei' põe; 'pendente' limpa os dois", async () => {
    const gravar = async (marca: string) => {
      estado.chamadas = [];
      preparar();
      expect((await editarItem(ITEM, form({ nome: "Café", secao: "Mercearia", estado: marca }))).error).toBeNull();
      return gravacoes()[0].arg as Record<string, unknown>;
    };
    expect(await gravar("nao_tinha")).toMatchObject({ situacao: "nao_tinha", comprado_em: null });
    expect(await gravar("depois")).toMatchObject({ situacao: "depois", comprado_em: null });
    expect(await gravar("pendente")).toMatchObject({ situacao: null, comprado_em: null });
    const comprei = await gravar("comprei");
    expect(comprei.situacao).toBeNull();
    expect(comprei.comprado_em).toMatch(/^\d{4}-/);
  });

  it("ficha antiga não tira do carrinho o que a outra pessoa pegou", async () => {
    const filtros = async (extra: Record<string, string>) => {
      estado.chamadas = [];
      preparar();
      await editarItem(ITEM, form({ nome: "Café", secao: "Mercearia", ...extra }));
      return gravacoes()[0].filtros.map((f) => f[0]);
    };
    expect(await filtros({ estado: "pendente" })).toContain("comprado_em");
    // A ficha mostrava "Comprei": desmarcar é o pedido.
    expect(await filtros({ estado: "pendente", noCarrinho: "1" })).not.toContain("comprado_em");
    expect(await filtros({ estado: "comprei" })).not.toContain("comprado_em");
    expect(await filtros({})).not.toContain("comprado_em");
  });

  it("banco sem a 0038: 'Comprei' pela ficha ainda salva", async () => {
    preparar();
    estado.escritasEmOrdem = [{ data: null, error: { code: "PGRST204", message: "situacao" } }];
    expect((await editarItem(ITEM, form({ nome: "Café", secao: "Mercearia", estado: "comprei" }))).error).toBeNull();
    expect(gravacoes()[1].arg).not.toHaveProperty("situacao");
    expect(gravacoes()[1].arg).toHaveProperty("comprado_em");
  });

  it("estado inventado não chega ao banco", async () => {
    const r = await editarItem(ITEM, form({ nome: "Café", secao: "Mercearia", estado: "sumiu" }));
    expect(r.error).toBe("Item inválido.");
    expect(estado.chamadas).toHaveLength(0);
  });

  it("quantidade em kg grava sem tamanho de pacote", async () => {
    preparar();
    await editarItem(ITEM, form({ nome: "Arroz", quantidade: "2 kg", secao: "Mercearia", preco: "6", tam: "5", un: "kg" }));
    expect(gravacoes()[0].arg).toMatchObject({ quantidade: "2 kg", pack_size: null, pack_unit: null, pack_count: null });
  });

  it("recusa código que já está em outro item da mesma lista", async () => {
    preparar();
    estado.leituras["nome, ean"] = { data: [{ nome: "Requeijão", ean: "7891000100103" }], error: null };
    const r = await editarItem(ITEM, form({ nome: "A", secao: "Outros", ean: "7891000100103" }));
    expect(r.error).toBe('Este código de barras já está em "Requeijão" nesta lista.');
    expect(gravacoes()).toHaveLength(0);
  });

  it("recusa código e tamanho inválidos antes do banco; vazio apaga", async () => {
    expect((await editarItem(ITEM, form({ nome: "A", secao: "Outros", ean: "12" }))).error).toBe("Código de barras inválido.");
    expect((await editarItem(ITEM, form({ nome: "A", secao: "Outros", tam: "5", un: "folhas" }))).error).toMatch(/Tamanho/);
    expect(estado.chamadas).toHaveLength(0);
    preparar();
    await editarItem(ITEM, form({ nome: "A", secao: "Outros", ean: "", tam: "", un: "" }));
    expect(gravacoes()[0].arg).toMatchObject({ ean: null, pack_size: null, pack_unit: null, pack_count: null });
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
    estado.leituras["lista_id, nome"] = { data: null, error: null };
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

  it("o Desfazer da caixa devolve a marca que o item tinha", async () => {
    await alternarItem(ITEM, false, "depois");
    expect(gravacoes()[0].arg).toEqual({ comprado_em: null, situacao: "depois" });
    estado.chamadas = [];
    expect((await alternarItem(ITEM, false, "sumiu" as never)).error).toBe("Item inválido.");
    expect(estado.chamadas).toHaveLength(0);
  });

  it("marcar tira o 'Não tinha'/'Depois'", async () => {
    await alternarItem(ITEM, true);
    expect(gravacoes()[0].arg).toMatchObject({ situacao: null });
  });

  it("banco sem a 0038: marcar continua funcionando", async () => {
    estado.escritasEmOrdem = [{ data: null, error: { code: "PGRST204", message: "situacao" } }];
    expect((await alternarItem(ITEM, true)).error).toBeNull();
    expect(gravacoes()).toHaveLength(2);
    expect(gravacoes()[1].arg).not.toHaveProperty("situacao");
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

  it("item já arquivado (histórico da compra) não é apagado", async () => {
    await excluirItem(ITEM);
    expect(gravacoes()[0].filtros).toEqual(expect.arrayContaining([["arquivado_em", [null]]]));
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

  it("com ids, arquiva só eles (o que a outra pessoa marcou depois fica)", async () => {
    const id = "88888888-8888-4888-8888-888888888881";
    await limparComprados(LISTA, [id]);
    expect(gravacoes()[0].filtros).toEqual(expect.arrayContaining([["id", [[id]]]]));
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

const CAT = "33333333-3333-4333-8333-333333333333";
const FORMA = "44444444-4444-4444-8444-444444444444";
const CARTAO = "55555555-5555-4555-8555-555555555555";
const CONTA = "66666666-6666-4666-8666-666666666666";
const LANC = "77777777-7777-4777-8777-777777777777";
const I1 = "88888888-8888-4888-8888-888888888881";
const I2 = "88888888-8888-4888-8888-888888888882";

const compra = (campos: Record<string, string> = {}, itens = [I1, I2]) => {
  const f = form({ descricao: "Mercado", valor: "13,00", categoriaId: CAT, formaPagamentoId: FORMA, respType: "casal", abastecerDespensa: "1", ...campos });
  for (const i of itens) f.append("item", i);
  return f;
};
const rpc = (nome: string) => estado.chamadas.find((c) => c.tabela === nome)?.arg as
  | { p_lista: string; p_itens: string[]; p_lancamento: Record<string, unknown>; p_lancamento_id?: string }
  | undefined;
const leite = { id: I1, lista_id: LISTA, nome: "Leite", quantidade: "2 un", preco: 6.5, ean: "7891000100103", comprado_em: "2026-12-10T10:00:00Z" };
const pao = { id: I2, lista_id: LISTA, nome: "Pão", quantidade: null, preco: 10, ean: null, comprado_em: "2026-12-10T10:00:00Z" };

describe("finalizarCompraNoMercado", () => {
  beforeEach(() => {
    estado.leituras["nivel1"] = { data: { nivel1: "Essenciais" }, error: null };
    estado.leituras["id, nome"] = { data: { id: FORMA, nome: "Pix" }, error: null };
    estado.leituras["compartilhada_com"] = { data: { compartilhada_com: null }, error: null };
    estado.leituras["id, name, barcode_ean, quantity, created_at"] = { data: [], error: null };
    estado.leituras["*"] = { data: [leite], error: null };
    estado.escritasEmOrdem = [{ data: LANC, error: null }];
  });

  it("grava gasto e baixa numa chamada só, com os itens que estavam no carrinho", async () => {
    const r = await finalizarCompraNoMercado(LISTA, compra({ fornecedor: "Atacadão" }));
    expect(r).toMatchObject({ error: null, lancamentoId: LANC });
    expect(rpc("fechar_compra")).toMatchObject({ p_lista: LISTA, p_itens: [I1, I2] });
    expect(rpc("fechar_compra")!.p_lancamento).toMatchObject({
      valor: 13,
      categoria_id: CAT,
      forma_pagamento_id: FORMA,
      resp_type: "casal",
      split_pct: 50,
      status_pagamento: "Pago",
      fornecedor: "Atacadão",
    });
    expect(gravacoes().map((g) => g.tabela)).toEqual(["fechar_compra", "itens_compra", "products_catalog", "pantry_items"]);
  });

  const liberacao = () => gravacoes().find((g) => g.tabela === "itens_compra");

  it("fechada a compra, 'Não tinha' e 'Depois' voltam a pendentes, só nesta lista e família", async () => {
    await finalizarCompraNoMercado(LISTA, compra());
    expect(liberacao()).toMatchObject({ op: "update", arg: { situacao: null } });
    expect(liberacao()!.filtros).toEqual([
      ["household_id", ["h1"]],
      ["lista_id", [LISTA]],
      ["situacao", ["is", null]],
    ]);
  });

  it("compra recusada: os marcados continuam como estão", async () => {
    estado.escritasEmOrdem = [{ data: null, error: { code: "P0001", message: "carrinho mudou" } }];
    await finalizarCompraNoMercado(LISTA, compra());
    expect(liberacao()).toBeUndefined();
  });

  it("se a volta falhar, a compra continua fechada e a tela avisa", async () => {
    estado.escritasEmOrdem = [{ data: LANC, error: null }, { data: null, error: { code: "XX000", message: "x" } }];
    const r = await finalizarCompraNoMercado(LISTA, compra());
    expect(r.lancamentoId).toBe(LANC);
    expect(r.error).toMatch(/continuam marcados/);
    expect(gravacoes().some((g) => g.tabela === "desfazer_compra" || g.op === "delete")).toBe(false);
  });

  it("se a volta e a despensa falharem, a tela fala das duas coisas", async () => {
    const x = { data: null, error: { code: "XX000", message: "x" } };
    estado.escritasEmOrdem = [{ data: LANC, error: null }, x, x];
    const r = await finalizarCompraNoMercado(LISTA, compra());
    expect(r.error).toMatch(/continuam marcados/);
    expect(r.error).toMatch(/despensa/);
  });

  it("crédito: vai para o cartão, a pagar no vencimento da fatura", async () => {
    estado.leituras["id, nome"] = { data: { id: FORMA, nome: "Crédito" }, error: null };
    estado.leituras["id, dia_fechamento, dia_vencimento, resp_type"] = {
      data: [{ id: CARTAO, dia_fechamento: 3, dia_vencimento: 10, resp_type: "casal" }],
      error: null,
    };
    await finalizarCompraNoMercado(LISTA, compra({ cartaoId: CARTAO }));
    const l = rpc("fechar_compra")!.p_lancamento;
    expect(l).toMatchObject({ cartao_id: CARTAO, status_pagamento: "A Pagar" });
    expect(String(l.data_pagamento).endsWith("-10")).toBe(true);
    expect(String(l.data_pagamento) > String(l.data)).toBe(true);
  });

  it("havendo cartão ou conta, é preciso escolher um que sirva", async () => {
    estado.leituras["id, resp_type"] = { data: [{ id: CONTA, resp_type: "casal" }], error: null };
    expect((await finalizarCompraNoMercado(LISTA, compra())).error).toBe("Escolha a conta de onde saiu.");
    expect((await finalizarCompraNoMercado(LISTA, compra({ contaId: CARTAO }))).error).toBe("Conta inválida.");
    estado.leituras["id, nome"] = { data: { id: FORMA, nome: "Crédito" }, error: null };
    estado.leituras["id, dia_fechamento, dia_vencimento, resp_type"] = {
      data: [{ id: CARTAO, dia_fechamento: 3, dia_vencimento: 10, resp_type: "casal" }],
      error: null,
    };
    expect((await finalizarCompraNoMercado(LISTA, compra())).error).toBe("Escolha o cartão.");
    expect(gravacoes()).toEqual([]);
  });

  it("Pix com conta: o gasto sai dela", async () => {
    estado.leituras["id, resp_type"] = { data: [{ id: CONTA, resp_type: "casal" }], error: null };
    await finalizarCompraNoMercado(LISTA, compra({ contaId: CONTA }));
    expect(rpc("fechar_compra")!.p_lancamento).toMatchObject({ conta_id: CONTA, status_pagamento: "Pago" });
  });

  it("gasto parecido, inclusive de cupom: pergunta antes e nada é gravado", async () => {
    const parecido = { id: LANC, valor: 13.5, data: "2026-12-10", descricao: "Mercado (NFC-e)", import_chave: "nfce:123" };
    estado.leituras["id, valor, data, descricao, import_chave"] = { data: [parecido], error: null };
    const r = await finalizarCompraNoMercado(LISTA, compra());
    expect(r.error).toMatch(/parecido/);
    expect(r.parecido).toMatchObject({ valor: 13.5, descricao: "Mercado (NFC-e)" });
    expect(gravacoes()).toEqual([]);

    expect(await finalizarCompraNoMercado(LISTA, compra({ outraCompra: "1" }))).toMatchObject({ error: null, lancamentoId: LANC });
  });

  it("sem item no pedido, nada é gravado", async () => {
    expect((await finalizarCompraNoMercado(LISTA, compra({}, []))).error).toMatch(/já foi finalizada/);
    expect(gravacoes()).toEqual([]);
  });

  it("o banco recusa (a outra pessoa fechou antes): a mensagem dele chega e a despensa não muda", async () => {
    estado.escritasEmOrdem = [{ data: null, error: { code: "P0001", message: "Esta compra já foi finalizada. Recarregue a página." } }];
    const r = await finalizarCompraNoMercado(LISTA, compra());
    expect(r.error).toBe("Esta compra já foi finalizada. Recarregue a página.");
    expect(gravacoes().map((g) => g.tabela)).toEqual(["fechar_compra"]);
  });

  it("lista restrita (ou que não deu para ler) não alimenta catálogo nem despensa", async () => {
    for (const lista of [{ data: { compartilhada_com: ["m2"] }, error: null }, { data: null, error: { code: "XX000", message: "x" } }]) {
      estado.chamadas = [];
      estado.escritasEmOrdem = [{ data: LANC, error: null }];
      estado.leituras["compartilhada_com"] = lista;
      expect((await finalizarCompraNoMercado(LISTA, compra({ respType: "member" }))).error).toBeNull();
      expect(gravacoes().map((g) => g.tabela)).toEqual(["fechar_compra", "itens_compra"]);
    }
  });

  it("o mesmo item duas vezes na compra soma na despensa", async () => {
    estado.leituras["id, name, barcode_ean, quantity, created_at"] = { data: [{ id: "p1", name: "Leite", barcode_ean: null, quantity: 1 }], error: null };
    estado.leituras["*"] = {
      data: [
        { ...leite, ean: null },
        { ...leite, id: I2, nome: "leite", quantidade: "3", ean: null },
      ],
      error: null,
    };
    await finalizarCompraNoMercado(LISTA, compra());
    const despensa = gravacoes().filter((g) => g.tabela === "pantry_items");
    expect(despensa).toHaveLength(1);
    expect(despensa[0]).toMatchObject({ op: "update", arg: { quantity: 6 } });
  });

  it("despensa que falha não some calada: o gasto fica e o aviso diz o que faltou", async () => {
    estado.leituras["id, name, barcode_ean, quantity, created_at"] = { data: null, error: { code: "42501", message: "x" } };
    const r = await finalizarCompraNoMercado(LISTA, compra());
    expect(r).toMatchObject({ error: "A compra foi lançada, mas a despensa e o catálogo não foram atualizados.", lancamentoId: LANC });
  });
});

describe("desfazerCompra", () => {
  beforeEach(() => {
    estado.leituras["created_at"] = { data: { created_at: "2026-12-10T10:00:00Z" }, error: null };
    estado.leituras["compartilhada_com"] = { data: { compartilhada_com: null }, error: null };
    estado.escritasEmOrdem = [{ data: [leite, pao], error: null }];
  });

  it("devolve os itens e tira da despensa o que a compra somou; linha criada por ela é apagada", async () => {
    estado.leituras["id, name, barcode_ean, quantity, created_at"] = {
      data: [
        { id: "p1", name: "Leite", barcode_ean: "7891000100103", quantity: 5, created_at: "2026-01-01T00:00:00Z" },
        { id: "p2", name: "Pão", barcode_ean: null, quantity: 1, created_at: "2026-12-10T10:00:01Z" },
      ],
      error: null,
    };
    expect((await desfazerCompra(LANC)).error).toBeNull();
    expect(estado.chamadas.find((c) => c.tabela === "desfazer_compra")?.arg).toEqual({ p_lancamento: LANC });
    const despensa = gravacoes().filter((g) => g.tabela === "pantry_items");
    expect(despensa.map((g) => [g.op, g.filtros[0][1][0]])).toEqual([["update", "p1"], ["delete", "p2"]]);
    expect(despensa[0].arg).toMatchObject({ quantity: 3 });
  });

  it("o banco recusa: a despensa não muda", async () => {
    estado.escritasEmOrdem = [{ data: null, error: { code: "P0001", message: "Esta compra não pode mais ser desfeita." } }];
    expect((await desfazerCompra(LANC)).error).toBe("Esta compra não pode mais ser desfeita.");
    expect(gravacoes().map((g) => g.tabela)).toEqual(["desfazer_compra"]);
  });

  it("id inválido não chega ao banco", async () => {
    expect((await desfazerCompra("x")).error).toBeTruthy();
    expect(estado.chamadas).toEqual([]);
  });
});

describe("cupom fiscal", () => {
  const CHAVE = "43261112345678000190650010000012341000012345";
  const V1 = `https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx?chNFe=${CHAVE}&nVersao=100&tpAmb=1&vNF=142.80&cHashQRCode=ABC`;
  const V2 = `https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=${CHAVE}|2|1|1|ABCDEF0123`;
  const naLista = (campos: Record<string, string> = {}, itens = [I1, I2]) => {
    const f = form({ listaId: LISTA, formaPagamentoId: FORMA, ...campos });
    for (const i of itens) f.append("item", i);
    return f;
  };
  const soLancar = (campos: Record<string, string> = {}) => form({ formaPagamentoId: FORMA, ...campos });
  const parecido = { id: LANC, valor: 141, data: "2026-12-10", descricao: "Mercado" };
  const inserido = () => gravacoes().find((g) => g.tabela === "lancamentos" && g.op === "insert")?.arg as Record<string, unknown>;

  beforeEach(() => {
    estado.leituras["id, nome, nivel1"] = { data: [{ id: "cat-merc", nome: "Supermercado", nivel1: "Essenciais" }], error: null };
    estado.leituras["id, nome"] = { data: { id: FORMA, nome: "Pix" }, error: null };
    estado.leituras["id, nome, compartilhada_com"] = { data: [{ id: LISTA, nome: "Mercado", compartilhada_com: null }], error: null };
    estado.leituras["*"] = { data: [leite, pao], error: null };
    estado.leituras["id, name, barcode_ean, quantity, created_at"] = { data: [], error: null };
  });

  it("lerCupom não grava nada e mostra o carrinho que seria baixado", async () => {
    const r = await lerCupom(V1);
    expect(r.cupom).toMatchObject({ valor: 142.8, lista: { id: LISTA, nome: "Mercado", itens: [I1, I2] }, parecido: null });
    expect(gravacoes()).toEqual([]);
  });

  it("depois do fechamento manual, o mesmo cupom não cria outro gasto sem a pessoa confirmar", async () => {
    estado.leituras["id, valor, data, descricao, import_chave"] = { data: [parecido], error: null };
    expect((await lerCupom(V1)).cupom?.parecido).toMatchObject({ id: LANC, valor: 141 });
    expect((await processarCupomAutomatico(V1, soLancar())).error).toMatch(/parecido/);
    expect(gravacoes()).toEqual([]);
    estado.escritasEmOrdem = [{ data: { id: "novo" }, error: null }];
    expect((await processarCupomAutomatico(V1, soLancar({ outraCompra: "1" }))).error).toBeNull();
  });

  it("valor distante não é parecido", async () => {
    estado.leituras["id, valor, data, descricao, import_chave"] = { data: [{ ...parecido, valor: 100 }], error: null };
    expect((await lerCupom(V1)).cupom?.parecido).toBeNull();
  });

  it("gasto importado do extrato também é avisado, mas não recebe o cupom; o que já tem cupom não conta", async () => {
    const chaveDe = (import_chave: string) => ({ data: [{ ...parecido, import_chave }], error: null });
    estado.leituras["id, valor, data, descricao, import_chave"] = chaveDe("ofx:123");
    expect((await lerCupom(V1)).cupom?.parecido).toMatchObject({ importado: true });
    estado.leituras["id, valor, data, descricao, import_chave"] = chaveDe("nfce:outra");
    expect((await lerCupom(V1)).cupom?.parecido).toBeNull();
  });

  it("se um item pedido saiu do carrinho, o cupom não lança o valor cheio", async () => {
    estado.leituras["*"] = { data: [leite], error: null };
    expect((await processarCupomAutomatico(V1, naLista())).error).toMatch(/carrinho mudou/);
    expect(gravacoes()).toEqual([]);
  });

  it("anexar põe a chave no gasto que já existe, sem criar outro", async () => {
    expect((await anexarCupom(V1, LANC)).error).toBeNull();
    const [g] = gravacoes();
    expect(g).toMatchObject({ tabela: "lancamentos", op: "update", arg: { import_chave: `nfce:${CHAVE}` } });
    expect(g.filtros).toEqual(expect.arrayContaining([["id", [LANC]], ["household_id", ["h1"]], ["import_chave", [null]]]));
  });

  it("sem escolher a lista, o carrinho não é tocado", async () => {
    estado.escritasEmOrdem = [{ data: { id: "lanc-1" }, error: null }];
    const r = await processarCupomAutomatico(V1, soLancar());
    expect(r).toMatchObject({ error: null, lancamentoId: "lanc-1", valor: 142.8, baixouLista: false });
    expect(gravacoes().map((g) => g.tabela)).toEqual(["lancamentos"]);
    expect(inserido()).toMatchObject({ valor: 142.8, import_chave: `nfce:${CHAVE}`, household_id: "h1", created_by: "u1" });
  });

  it("escolhendo a lista, gasto e baixa saem juntos; a despensa recebe o que saiu", async () => {
    estado.escritasEmOrdem = [{ data: LANC, error: null }];
    const r = await processarCupomAutomatico(V1, naLista({}, [I1]));
    expect(r).toMatchObject({ error: null, lancamentoId: LANC, baixouLista: true });
    expect(rpc("fechar_compra")).toMatchObject({ p_lista: LISTA, p_itens: [I1] });
    expect(rpc("fechar_compra")!.p_lancamento).toMatchObject({ import_chave: `nfce:${CHAVE}`, valor: 142.8 });
    expect(gravacoes().find((g) => g.tabela === "itens_compra")).toMatchObject({ op: "update", arg: { situacao: null } });
  });

  it("sem vNF (QR v2): a soma dos itens escolhidos, se todos têm preço", async () => {
    estado.escritasEmOrdem = [{ data: LANC, error: null }];
    expect(await processarCupomAutomatico(V2, naLista())).toMatchObject({ error: null, valor: 23 });
    estado.leituras["*"] = { data: [leite, { ...pao, preco: null }], error: null };
    estado.chamadas = [];
    expect((await processarCupomAutomatico(V2, naLista())).error).toMatch(/Informe o valor/);
    expect(gravacoes()).toEqual([]);
  });

  it("lista pedida e não encontrada: recusa", async () => {
    const OUTRA = "99999999-9999-4999-8999-999999999999";
    expect((await processarCupomAutomatico(V1, naLista({ listaId: OUTRA }))).error).toBe("Lista inválida.");
    expect(gravacoes()).toEqual([]);
  });

  it("o mesmo cupom de novo é barrado", async () => {
    estado.escritasEmOrdem = [{ data: null, error: { code: "23505", message: "duplicate key" } }];
    expect((await processarCupomAutomatico(V1, soLancar())).error).toBe("Esse cupom já foi lançado.");
  });

  it("itens da nota (XML) entram no catálogo sem upsert sobre colunas sem permissão", async () => {
    estado.leituras["*"] = { data: [], error: null };
    estado.escritasEmOrdem = [{ data: { id: "lanc-1" }, error: null }];
    const xml =
      `<nfeProc><infNFe Id="NFe${CHAVE}"><emit><xNome>Mercado Bom</xNome></emit>` +
      "<det><prod><cEAN>7891000100103</cEAN><xProd>LEITE</xProd><qCom>2</qCom><uCom>UN</uCom><vUnCom>6.50</vUnCom></prod></det>" +
      "<vNF>13.00</vNF></infNFe></nfeProc>";
    expect((await processarCupomAutomatico(xml, soLancar())).error).toBeNull();
    const novo = gravacoes().find((g) => g.tabela === "products_catalog" && g.op === "upsert")!;
    expect(novo.opcoes).toEqual({ onConflict: "household_id,barcode_ean", ignoreDuplicates: true });
    const atualiza = gravacoes().find((g) => g.tabela === "products_catalog" && g.op === "update")!;
    const permitidas = ["name", "brand", "category", "image_url", "unit", "last_paid_price", "last_market_name", "updated_at"];
    expect(Object.keys(atualiza.arg as object).every((k) => permitidas.includes(k))).toBe(true);
    expect(atualiza.arg).toMatchObject({ last_paid_price: 6.5, name: "LEITE", last_market_name: "Mercado Bom" });
  });

  it("QR sem a chave de acesso é recusado", async () => {
    const semChave = "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=abc|2|1|1|59.90";
    expect((await lerCupom(semChave)).error).toMatch(/chave de acesso/);
    expect((await processarCupomAutomatico(semChave, soLancar())).error).toMatch(/chave de acesso/);
    expect(gravacoes()).toEqual([]);
  });

  it("sem sessão: nada no banco", async () => {
    estado.ctx = null;
    expect((await processarCupomAutomatico(V1, soLancar())).error).toBe("Sua sessão expirou. Entre de novo.");
    expect((await anexarCupom(V1, LANC)).error).toBe("Sua sessão expirou. Entre de novo.");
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
    estado.leituras["id, nome, ean, quantidade, comprado_em"] = { data: [{ id: ITEM, nome: "Leite 1L", ean: null }], error: null };
    await biparNoCarrinho(LISTA, bipe({ qtd: "1" }));
    const update = gravacoes()[0];
    expect(update.op).toBe("update");
    expect(update.arg).toMatchObject({ preco: 5.9 });
    expect(update.arg).not.toHaveProperty("quantidade");
  });

  it("item por kg bipado com preço de embalagem passa a contar 1 pacote (não multiplica pelo peso)", async () => {
    estado.leituras["id, nome, ean, quantidade, comprado_em"] = { data: [{ id: ITEM, nome: "Leite 1L", ean: null, quantidade: "2 kg" }], error: null };
    await biparNoCarrinho(LISTA, bipe({}));
    expect(gravacoes()[0].arg).toMatchObject({ preco: 5.9, quantidade: "1" });
  });

  it("tamanho de embalagem não vira quantidade: '400 g' é recusado e nada é gravado", async () => {
    const r = await biparNoCarrinho(LISTA, bipe({ qtd: "400 g" }));
    expect(r.error).toMatch(/Quantidade inválida/);
    expect(gravacoes()).toHaveLength(0);
  });
});

describe("biparNoCarrinho: o item é meu, o produto é do catálogo", () => {
  const EAN = "7891000100103";
  const bipe = (extra: Record<string, string>) =>
    form({ ean: EAN, nome: "Leite", produto: "Leite Integral Shefa 1 L", marca: "Shefa", preco: "5,20", ...extra });
  const noItem = () => gravacoes().find((g) => g.tabela === "itens_compra")!;
  const noCatalogo = () => gravacoes().find((g) => g.tabela === "products_catalog")!;

  beforeEach(() => {
    estado.leituras["compartilhada_com"] = { data: { compartilhada_com: null }, error: null };
  });

  it("'Leite' já na lista: o item é atualizado com o nome dele e nada duplica", async () => {
    estado.leituras["id, nome, ean, quantidade, comprado_em"] = { data: [{ id: ITEM, nome: "Leite", ean: null }], error: null };
    await biparNoCarrinho(LISTA, bipe({}));
    expect(noItem().op).toBe("update");
    expect(noItem().arg).toMatchObject({ preco: 5.2, ean: EAN });
    expect(noItem().arg).not.toHaveProperty("nome");
  });

  it("o item escolhido vale mais que o código: código em 'Leite', nome 'Pão' → atualiza o Pão", async () => {
    estado.leituras["id, nome, ean, quantidade, comprado_em"] = {
      data: [{ id: ITEM, nome: "Leite", ean: EAN }, { id: "33333333-3333-4333-8333-333333333333", nome: "Pão", ean: null }],
      error: null,
    };
    await biparNoCarrinho(LISTA, bipe({ nome: "Pão" }));
    expect(noItem().op).toBe("update");
    expect(noItem().filtros).toEqual(expect.arrayContaining([["id", ["33333333-3333-4333-8333-333333333333"]]]));
  });

  it("nome que não está na lista não é puxado para o item que tem o código: nasce item novo", async () => {
    estado.leituras["id, nome, ean, quantidade, comprado_em"] = { data: [{ id: ITEM, nome: "Leite", ean: EAN }], error: null };
    await biparNoCarrinho(LISTA, bipe({ nome: "Bebida láctea" }));
    expect(noItem().op).toBe("insert");
  });

  it("item já no carrinho com outro produto: recusa em vez de trocar o preço e o código do que já foi pego", async () => {
    estado.leituras["id, nome, ean, quantidade, comprado_em"] = {
      data: [{ id: ITEM, nome: "Leite", ean: "7890000000017", comprado_em: "2026-12-11T10:00:00Z" }],
      error: null,
    };
    const r = await biparNoCarrinho(LISTA, bipe({}));
    expect(r.error).toMatch(/já está no carrinho com outro produto/);
    expect(gravacoes()).toEqual([]);
  });

  it("mesmo código de novo, item já no carrinho: atualiza como antes", async () => {
    estado.leituras["id, nome, ean, quantidade, comprado_em"] = {
      data: [{ id: ITEM, nome: "Leite", ean: EAN, comprado_em: "2026-12-11T10:00:00Z" }],
      error: null,
    };
    expect((await biparNoCarrinho(LISTA, bipe({}))).error).toBeNull();
    expect(noItem().op).toBe("update");
  });

  it("item novo leva o nome da pessoa, não o do produto", async () => {
    await biparNoCarrinho(LISTA, bipe({}));
    expect(noItem().op).toBe("insert");
    expect(noItem().arg).toMatchObject({ nome: "Leite", ean: EAN });
  });

  it("catálogo já com o código: o nome do produto não é sobrescrito pelo nome do item, e a marca entra", async () => {
    await biparNoCarrinho(LISTA, bipe({}));
    const atualiza = noCatalogo();
    expect(atualiza.op).toBe("update");
    expect(atualiza.arg).toMatchObject({ name: "Leite Integral Shefa 1 L", brand: "Shefa", last_paid_price: 5.2 });
  });

  it("catálogo sem o código: nasce com o nome do produto e a marca", async () => {
    estado.leituras["id"] = { data: null, error: null };
    await biparNoCarrinho(LISTA, bipe({}));
    expect(noCatalogo().op).toBe("insert");
    expect(noCatalogo().arg).toMatchObject({ barcode_ean: EAN, name: "Leite Integral Shefa 1 L", brand: "Shefa" });
  });

  it("sem produto no formulário (cliente antigo): o catálogo segue como antes, com o nome digitado e sem marca", async () => {
    await biparNoCarrinho(LISTA, form({ ean: EAN, nome: "Leite 1L", preco: "5,90" }));
    expect(noCatalogo().arg).toMatchObject({ name: "Leite 1L" });
    expect(noCatalogo().arg).not.toHaveProperty("brand");
  });

  it("produto e marca do cliente: controle e direção de texto viram espaço; corte não parte emoji", async () => {
    await biparNoCarrinho(LISTA, bipe({ produto: "Leite\u202EShefa\u0000 1 L", marca: "😀".repeat(100) }));
    const arg = noCatalogo().arg as { name: string; brand: string };
    expect(arg.name).toBe("Leite Shefa  1 L");
    expect(Array.from(arg.brand)).toHaveLength(80);
    expect(arg.brand.endsWith("😀")).toBe(true);
  });

  it("produto lido sem marca: a marca antiga do catálogo não fica ao lado do nome novo", async () => {
    await biparNoCarrinho(LISTA, form({ ean: EAN, nome: "Leite", produto: "Leite Italac", preco: "5,00" }));
    expect(noCatalogo().arg).toMatchObject({ name: "Leite Italac", brand: null });
  });

  it("nome de produto e marca grandes demais são cortados no limite da coluna", async () => {
    await biparNoCarrinho(LISTA, bipe({ produto: "P".repeat(200), marca: "M".repeat(200) }));
    const arg = noCatalogo().arg as { name: string; brand: string };
    expect(arg.name).toHaveLength(120);
    expect(arg.brand).toHaveLength(80);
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

describe("item repetido na lista", () => {
  const item = (extra: Record<string, unknown> = {}) => {
    estado.leituras["quantidade, comprado_em, situacao"] = {
      data: { quantidade: "12", comprado_em: null, situacao: null, ...extra },
      error: null,
    };
  };

  it("ficha salva sem trocar o nome mesmo com outro item de mesmo nome", async () => {
    estado.leituras["lista_id, nome"] = { data: { lista_id: LISTA, nome: "Leite" }, error: null };
    estado.leituras["nome"] = { data: [{ nome: "Leite" }], error: null };
    const r = await editarItem(ITEM, form({ nome: "Leite", quantidade: "2", secao: "Bebidas", preco: "5" }));
    expect(r.error).toBeNull();
  });

  it("soma na quantidade que a folha mostrou e aplica o preço digitado", async () => {
    item();
    const r = await somarAoItem(ITEM, { vista: "12", acrescimo: "12", preco: 4.9 });
    expect(r.error).toBeNull();
    expect(gravacoes()[0]).toMatchObject({ op: "update", arg: { quantidade: "24", preco: 4.9 } });
  });

  it("não soma se a quantidade mudou desde a pergunta", async () => {
    item({ quantidade: "24" });
    const r = await somarAoItem(ITEM, { vista: "12", acrescimo: "12", preco: null });
    expect(r.error).toContain("mudou");
    expect(gravacoes()).toHaveLength(0);
  });

  it("não soma em item que já está no carrinho ou marcado", async () => {
    item({ comprado_em: "2026-12-12T10:00:00Z" });
    expect((await somarAoItem(ITEM, { vista: "12", acrescimo: "1", preco: null })).error).not.toBeNull();
    item({ situacao: "depois" });
    expect((await somarAoItem(ITEM, { vista: "12", acrescimo: "1", preco: null })).error).not.toBeNull();
    expect(gravacoes()).toHaveLength(0);
  });
});
