import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  erro: null as Erro | null, // resultado de qualquer consulta ou escrita
  leitura: null as unknown, // data de um select
  erroRpc: null as Erro | null,
  chamadas: [] as { tabela: string; op: string; arg: unknown; filtros: [string, unknown][] }[],
  rpcs: [] as { nome: string; args: unknown }[],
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
    rpc: async (nome: string, args: unknown) => {
      estado.rpcs.push({ nome, args });
      return { data: 0, error: estado.erroRpc };
    },
    from: (tabela: string) => {
      const chamada = { tabela, op: "select", arg: undefined as unknown, filtros: [] as [string, unknown][] };
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              estado.chamadas.push(chamada);
              const data = chamada.op === "select" ? estado.leitura : null;
              return Promise.resolve({ data, error: estado.erro }).then(ok, ko);
            };
          }
          if (prop === "update" || prop === "delete") {
            return (arg?: unknown) => {
              chamada.op = prop;
              chamada.arg = arg;
              return proxy;
            };
          }
          if (prop === "eq") {
            return (coluna: string, valor: unknown) => {
              chamada.filtros.push([coluna, valor]);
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

import { concluirProjeto, criarProjeto, desfazerEscolha, editarProjeto, escolherCotacao, excluirFornecedor, excluirProjeto, prorrogarPrazo } from "./actions";

const PROJETO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }] };
const escopo = [
  ["id", PROJETO],
  ["household_id", "h1"],
];

const novaData = (data: string) => {
  const f = new FormData();
  f.set("dataLimite", data);
  return f;
};

beforeEach(() => {
  estado.ctx = ctx;
  estado.erro = null;
  estado.leitura = null;
  estado.erroRpc = null;
  estado.chamadas = [];
  estado.rpcs = [];
});

describe("sem sessão", () => {
  it("nenhuma action vai ao banco", async () => {
    estado.ctx = null;
    expect((await concluirProjeto(PROJETO)).error).toBe("Sessão inválida.");
    expect((await prorrogarPrazo(PROJETO, novaData("2099-12-31"))).error).toBe("Sessão inválida.");
    expect((await excluirProjeto(PROJETO)).error).toBe("Sessão inválida.");
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("concluirProjeto", () => {
  it("muda só o status, escopado pela família do contexto", async () => {
    expect((await concluirProjeto(PROJETO)).error).toBeNull();
    expect(estado.chamadas).toEqual([
      { tabela: "projetos", op: "update", arg: { status: "Concluído" }, filtros: escopo },
    ]);
  });

  it("id que não é uuid não vai ao banco", async () => {
    expect((await concluirProjeto("1 or 1=1")).error).toBe("Projeto inválido.");
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("prorrogarPrazo", () => {
  it("grava só a nova data limite, escopada pela família do contexto", async () => {
    expect((await prorrogarPrazo(PROJETO, novaData("2099-12-31"))).error).toBeNull();
    expect(estado.chamadas).toEqual([
      { tabela: "projetos", op: "update", arg: { data_limite: "2099-12-31" }, filtros: escopo },
    ]);
  });

  it.each([
    ["data vazia", ""],
    ["formato brasileiro", "31/12/2099"],
    ["ano de 6 dígitos", "202611-01-01"],
    ["data que já passou", "2001-01-01"],
  ])("%s: falha sem update", async (_, data) => {
    expect((await prorrogarPrazo(PROJETO, novaData(data))).error).toBeTruthy();
    expect(estado.chamadas).toHaveLength(0);
  });

  it("id que não é uuid não vai ao banco", async () => {
    expect((await prorrogarPrazo("x", novaData("2099-12-31"))).error).toBe("Projeto inválido.");
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("excluirProjeto", () => {
  it("apaga escopado pela família e volta para a lista", async () => {
    await expect(excluirProjeto(PROJETO)).rejects.toThrow("REDIRECT /projetos");
    expect(estado.chamadas).toEqual([{ tabela: "projetos", op: "delete", arg: undefined, filtros: escopo }]);
  });

  it("erro do banco fica na tela, sem sair da página", async () => {
    estado.erro = { code: "42501", message: "permission denied for table projetos" };
    expect((await excluirProjeto(PROJETO)).error).toBe("Não foi possível excluir o projeto.");
  });
});

describe("datas opcionais de projeto", () => {
  const projeto = (dataLimite: string, extra: Record<string, string> = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ nome: "Reforma", orcamento: "1000", escopo: "casal", dataLimite, ...extra })) f.set(k, v);
    return f;
  };

  it.each(["infinity", "-infinity", "9999-12-31", "0001-01-01"])("%s: barra antes do banco ao criar e editar", async (data) => {
    expect((await criarProjeto(projeto(data))).error).toBe("Informe uma data entre os anos 2000 e 2100.");
    expect((await editarProjeto(PROJETO, projeto(data, { status: "Ativo" }))).error).toBe(
      "Informe uma data entre os anos 2000 e 2100.",
    );
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("escolherCotacao", () => {
  const COTACAO = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const CATEGORIA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const FORMA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const ETAPA = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const escolha = (extra: Record<string, string> = {}) => {
    const f = new FormData();
    const campos = { categoriaId: CATEGORIA, formaId: FORMA, parcelas: "1", primeiroVencimento: "2026-12-04", ...extra };
    for (const [k, v] of Object.entries(campos)) f.set(k, v);
    return f;
  };

  beforeEach(() => {
    estado.leitura = { valor: 4500 };
  });

  it("sem sessão nada vai ao banco", async () => {
    estado.ctx = null;
    expect((await escolherCotacao(COTACAO, escolha())).error).toBe("Sessão inválida.");
    expect((await desfazerEscolha(COTACAO)).error).toBe("Sessão inválida.");
    expect(estado.chamadas).toHaveLength(0);
    expect(estado.rpcs).toHaveLength(0);
  });

  it("lê o total da cotação escopado pela família e manda o plano refeito no servidor", async () => {
    // "valor" e a família no formulário são ignorados: o total vem do banco e a família do contexto
    const f = escolha({ parcelas: "3", etapaId: ETAPA, valor: "1", householdId: "h2", p_household_id: "h2" });
    expect((await escolherCotacao(COTACAO, f)).error).toBeNull();
    expect(estado.chamadas).toEqual([
      {
        tabela: "projeto_fornecedores",
        op: "select",
        arg: undefined,
        filtros: [
          ["id", COTACAO],
          ["household_id", "h1"],
        ],
      },
    ]);
    expect(estado.rpcs).toEqual([
      {
        nome: "escolher_cotacao",
        args: {
          p_id: COTACAO,
          p_household_id: "h1",
          p_categoria_id: CATEGORIA,
          p_forma_id: FORMA,
          p_etapa_id: ETAPA,
          p_parcelas: [
            { data: "2026-12-04", valor: 1500 },
            { data: "2027-01-04", valor: 1500 },
            { data: "2027-02-04", valor: 1500 },
          ],
        },
      },
    ]);
  });

  it("sinal com data + parcelas; etapa vazia vai como null", async () => {
    const f = escolha({ sinal: "1000", dataSinal: "2026-11-10", parcelas: "5", primeiroVencimento: "2026-12-10", etapaId: "" });
    expect((await escolherCotacao(COTACAO, f)).error).toBeNull();
    const args = estado.rpcs[0].args as { p_etapa_id: unknown; p_parcelas: { data: string; valor: number }[] };
    expect(args.p_etapa_id).toBeNull();
    expect(args.p_parcelas[0]).toEqual({ data: "2026-11-10", valor: 1000 });
    expect(args.p_parcelas.slice(1).map((p) => p.valor)).toEqual([700, 700, 700, 700, 700]);
  });

  it.each([
    ["cotação", "1 or 1=1", {}, "Cotação inválida."],
    ["categoria", COTACAO, { categoriaId: "x" }, "Escolha a categoria."],
    ["categoria vazia", COTACAO, { categoriaId: "" }, "Escolha a categoria."],
    ["forma", COTACAO, { formaId: "1;drop" }, "Escolha a forma de pagamento."],
    ["etapa", COTACAO, { etapaId: "etapa-1" }, "Etapa inválida."],
  ])("id inválido (%s): nada vai ao banco", async (_, id, extra, msg) => {
    expect((await escolherCotacao(id, escolha(extra))).error).toBe(msg);
    expect(estado.chamadas).toHaveLength(0);
    expect(estado.rpcs).toHaveLength(0);
  });

  it.each([
    ["sem parcelas", { parcelas: "0" }],
    ["parcelas quebradas", { parcelas: "2.5" }],
    ["sinal maior que o total", { sinal: "5000", dataSinal: "2026-11-10" }],
    ["sinal sem data", { sinal: "1000" }],
    ["data impossível", { primeiroVencimento: "2026-02-30" }],
    ["mais de 48", { parcelas: "49" }],
  ])("plano inválido (%s) não chama a rpc", async (_, extra) => {
    expect((await escolherCotacao(COTACAO, escolha(extra))).error).toBeTruthy();
    expect(estado.rpcs).toHaveLength(0);
  });

  it("cotação que não é da família (ou não existe) não chama a rpc", async () => {
    estado.leitura = null;
    expect((await escolherCotacao(COTACAO, escolha())).error).toBe("Cotação não encontrada.");
    expect(estado.rpcs).toHaveLength(0);
  });

  it("falha na leitura não chama a rpc", async () => {
    estado.erro = { code: "57014", message: "timeout" };
    expect((await escolherCotacao(COTACAO, escolha())).error).toBe("Não foi possível escolher a cotação.");
    expect(estado.rpcs).toHaveLength(0);
  });

  it("trava da rpc (P0001) aparece como veio; outro erro vira a mensagem genérica", async () => {
    estado.erroRpc = { code: "P0001", message: "Desfaça aquela escolha antes." };
    expect((await escolherCotacao(COTACAO, escolha())).error).toBe("Desfaça aquela escolha antes.");
    estado.erroRpc = { code: "23503", message: "violates foreign key constraint lancamentos_cotacao_familia_fk" };
    expect((await escolherCotacao(COTACAO, escolha())).error).toBe("Não foi possível escolher a cotação.");
  });
});

describe("desfazerEscolha", () => {
  const COTACAO = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

  it("chama desfazer_escolha com a família do contexto", async () => {
    expect((await desfazerEscolha(COTACAO)).error).toBeNull();
    expect(estado.rpcs).toEqual([{ nome: "desfazer_escolha", args: { p_id: COTACAO, p_household_id: "h1" } }]);
    expect(estado.chamadas).toHaveLength(0);
  });

  it("id que não é uuid não vai ao banco", async () => {
    expect((await desfazerEscolha("x")).error).toBe("Cotação inválida.");
    expect(estado.rpcs).toHaveLength(0);
  });

  it("trava da rpc aparece como veio", async () => {
    estado.erroRpc = { code: "P0001", message: "Esta cotação não está escolhida." };
    expect((await desfazerEscolha(COTACAO)).error).toBe("Esta cotação não está escolhida.");
  });
});

describe("excluirFornecedor", () => {
  const COTACAO = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

  it("cotação que já virou gasto não é excluída", async () => {
    estado.leitura = [{ id: "l1" }];
    expect((await excluirFornecedor(COTACAO)).error).toBe("Esta cotação já virou gasto: desfaça a escolha antes de excluir.");
    expect(estado.chamadas.filter((c) => c.op === "delete")).toHaveLength(0);
  });

  it("sem gasto, exclui escopado pela família; id inválido não vai ao banco", async () => {
    estado.leitura = [];
    expect((await excluirFornecedor(COTACAO)).error).toBeNull();
    expect(estado.chamadas.find((c) => c.op === "delete")).toMatchObject({ tabela: "projeto_fornecedores" });
    estado.chamadas = [];
    expect((await excluirFornecedor("x")).error).toBe("Cotação inválida.");
    expect(estado.chamadas).toHaveLength(0);
  });
});
