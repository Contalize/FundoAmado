import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  erro: null as Erro | null, // resultado de qualquer consulta ou escrita
  leitura: null as unknown, // data de um select
  erroRpc: null as Erro | null,
  escritos: [{ id: "x" }] as unknown, // data de update/delete com .select("id")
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
              // insert com .select() devolve a linha criada (o id do projeto novo)
              const data = chamada.op === "select" || chamada.op === "insert" ? estado.leitura : estado.escritos;
              return Promise.resolve({ data, error: estado.erro }).then(ok, ko);
            };
          }
          if (prop === "insert" || prop === "update" || prop === "delete") {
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

import { gerarCronograma } from "@/lib/modelos";
import { hojeSP } from "@/lib/periodo";
import {
  aplicarModelo,
  atualizarEtapa,
  atualizarMeta,
  concluirProjeto,
  criarEtapa,
  criarFornecedor,
  criarMeta,
  criarProjeto,
  desfazerEscolha,
  desfazerModelo,
  editarProjeto,
  escolherCotacao,
  excluirEtapa,
  excluirFornecedor,
  excluirMeta,
  excluirProjeto,
  prorrogarPrazo,
} from "./actions";

const PROJETO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }] };
const escopo = [
  ["id", PROJETO],
  ["household_id", "h1"],
];

const campos = (valores: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(valores)) f.set(k, v);
  return f;
};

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
  estado.escritos = [{ id: "x" }];
  estado.chamadas = [];
  estado.rpcs = [];
});

describe("sem sessão", () => {
  it("nenhuma action vai ao banco", async () => {
    estado.ctx = null;
    expect((await concluirProjeto(PROJETO)).error).toBe("Sua sessão expirou. Entre de novo.");
    expect((await prorrogarPrazo(PROJETO, novaData("2099-12-31"))).error).toBe("Sua sessão expirou. Entre de novo.");
    expect((await excluirProjeto(PROJETO)).error).toBe("Sua sessão expirou. Entre de novo.");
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

describe("update ou delete que não acha a linha não diz que salvou (LOG-24)", () => {
  it.each([
    ["concluir", () => concluirProjeto(PROJETO), "Projeto não encontrado. Recarregue a página."],
    ["prorrogar", () => prorrogarPrazo(PROJETO, novaData("2099-12-31")), "Projeto não encontrado. Recarregue a página."],
    ["excluir", () => excluirProjeto(PROJETO), "Projeto não encontrado. Recarregue a página."],
    ["andamento da etapa", () => atualizarEtapa(PROJETO, campos({ pct: "50" })), "Etapa não encontrada. Recarregue a página."],
    ["excluir etapa", () => excluirEtapa(PROJETO), "Etapa não encontrada. Recarregue a página."],
    ["meta", () => atualizarMeta(PROJETO, campos({ valorAtual: "10" })), "Meta não encontrada. Recarregue a página."],
    ["excluir meta", () => excluirMeta(PROJETO), "Meta não encontrada. Recarregue a página."],
  ])("%s", async (_, acao, msg) => {
    estado.escritos = [];
    expect((await acao()).error).toBe(msg);
  });
});

describe("ids e textos conferidos antes do banco (SEG-10)", () => {
  it.each([
    ["editar projeto", () => editarProjeto("x", campos({ nome: "Casa", orcamento: "0", status: "Ativo" })), "Projeto inválido."],
    ["etapa nova em projeto inválido", () => criarEtapa("x", campos({ nome: "Obra" })), "Projeto inválido."],
    ["andamento", () => atualizarEtapa("1 or 1=1", campos({ pct: "10" })), "Etapa inválida."],
    ["excluir etapa", () => excluirEtapa("x"), "Etapa inválida."],
    ["cotação em projeto inválido", () => criarFornecedor("x", campos({ item: "a", fornecedor: "b", valor: "1" })), "Projeto inválido."],
    ["meta com projeto inválido", () => criarMeta(campos({ titulo: "Viagem", valorAlvo: "10", escopo: "eu", projetoId: "x" })), "Projeto inválido."],
    ["atualizar meta", () => atualizarMeta("x", campos({ valorAtual: "1" })), "Meta inválida."],
    ["excluir meta", () => excluirMeta("x"), "Meta inválida."],
    ["nome do projeto longo", () => criarProjeto(campos({ nome: "a".repeat(81), orcamento: "0", escopo: "eu" })), "O nome pode ter até 80 caracteres."],
    ["ícone longo", () => editarProjeto(PROJETO, campos({ nome: "Casa", icone: "x".repeat(17), orcamento: "0", status: "Ativo" })), "O ícone pode ter até 16 caracteres."],
    ["fornecedor longo", () => criarFornecedor(PROJETO, campos({ item: "a", fornecedor: "b".repeat(81), valor: "1" })), "O fornecedor pode ter até 80 caracteres."],
    ["título da meta longo", () => criarMeta(campos({ titulo: "t".repeat(81), valorAlvo: "10", escopo: "eu" })), "O título pode ter até 80 caracteres."],
  ])("%s", async (_, acao, msg) => {
    expect((await acao()).error).toBe(msg);
    expect(estado.chamadas).toHaveLength(0);
  });

  it("orçamento do projeto com milhar: \"25.000\" grava 25000 (NAV-01)", async () => {
    estado.leitura = { id: PROJETO };
    await criarProjeto(campos({ nome: "Reforma", orcamento: "25.000", escopo: "eu" }));
    expect(estado.chamadas[0].arg).toMatchObject({ orcamento_total: 25000 });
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
    expect((await escolherCotacao(COTACAO, escolha())).error).toBe("Sua sessão expirou. Entre de novo.");
    expect((await desfazerEscolha(COTACAO)).error).toBe("Sua sessão expirou. Entre de novo.");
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

describe("modelo de projeto (Fase 2)", () => {
  const ANCORA = "2027-06-12";
  const form = (campos: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(campos)) f.set(k, v);
    return f;
  };
  const novo = (extra: Record<string, string> = {}) =>
    form({ nome: "Casamento", orcamento: "0", escopo: "casal", dataLimite: ANCORA, modelo: "casamento", ...extra });
  const aplicacao = (ancora: string) => {
    const { etapas, tarefas } = gerarCronograma("casamento", ancora, hojeSP());
    return { p_projeto_id: PROJETO, p_household_id: "h1", p_modelo: "casamento", p_etapas: etapas, p_tarefas: tarefas };
  };

  // Relógio fixo: a âncora é uma data futura, e a partir dela os testes quebrariam (QUA-02).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-19T15:00:00Z"));
    estado.leitura = { id: PROJETO }; // o insert devolve o projeto novo
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("sem sessão nada vai ao banco", async () => {
    estado.ctx = null;
    expect((await criarProjeto(novo())).error).toBe("Sua sessão expirou. Entre de novo.");
    expect((await aplicarModelo(PROJETO, form({ modelo: "casamento" }))).error).toBe("Sua sessão expirou. Entre de novo.");
    expect((await desfazerModelo(PROJETO)).error).toBe("Sua sessão expirou. Entre de novo.");
    expect(estado.chamadas).toHaveLength(0);
    expect(estado.rpcs).toHaveLength(0);
  });

  describe("criarProjeto com modelo", () => {
    it("cria na família do contexto e manda o cronograma calculado no servidor", async () => {
      // família e cronograma no formulário são ignorados
      const f = novo({ householdId: "h2", p_household_id: "h2", p_etapas: "[]", p_tarefas: "[]" });
      // sucesso leva ao projeto montado (lá está o aviso de quantas etapas e tarefas vieram, com o Desfazer)
      await expect(criarProjeto(f)).rejects.toThrow(/REDIRECT \/projetos\//);
      expect(estado.chamadas).toHaveLength(1);
      expect(estado.chamadas[0]).toMatchObject({
        tabela: "projetos",
        op: "insert",
        arg: { household_id: "h1", created_by: "u1", data_limite: ANCORA, resp_type: "casal" },
      });
      expect(estado.chamadas[0].arg).not.toHaveProperty("modelo"); // quem marca o modelo é a rpc
      expect(estado.rpcs).toEqual([{ nome: "aplicar_modelo", args: aplicacao(ANCORA) }]);
    });

    it.each(["lixo", "Casamento", "casamento ; drop", ""])("modelo %j é ignorado: projeto livre, sem data obrigatória", async (modelo) => {
      expect((await criarProjeto(novo({ modelo, dataLimite: "" }))).error).toBeNull();
      expect(estado.chamadas.map((c) => c.op)).toEqual(["insert"]);
      expect(estado.rpcs).toHaveLength(0);
    });

    it("com modelo e sem data: falha sem insert", async () => {
      expect((await criarProjeto(novo({ dataLimite: "" }))).error).toBe("Informe a data para montar o cronograma.");
      expect(estado.chamadas).toHaveLength(0);
      expect(estado.rpcs).toHaveLength(0);
    });

    it("erro do insert não chama a rpc", async () => {
      estado.erro = { code: "42501", message: "permission denied for table projetos" };
      expect((await criarProjeto(novo())).error).toBe("Não foi possível criar o projeto.");
      expect(estado.rpcs).toHaveLength(0);
    });

    it("erro do banco na rpc depois do insert: o projeto vazio sai (reenviar não duplica) e a mensagem diz o motivo", async () => {
      estado.erroRpc = { code: "P0001", message: "Confira os prazos do modelo." };
      expect((await criarProjeto(novo())).error).toBe("Confira os prazos do modelo.");
      expect(estado.chamadas.map((c) => c.op)).toEqual(["insert", "delete"]);
      expect(estado.chamadas[1]).toMatchObject({ tabela: "projetos" });

      // antes da 0022 a função não existe
      estado.chamadas = [];
      estado.erroRpc = { code: "PGRST202", message: "Could not find the function public.aplicar_modelo" };
      expect((await criarProjeto(novo())).error).toBe(
        "Falta aplicar a migration 0022 no banco para usar os modelos (veja o README).",
      );

      estado.erroRpc = { code: "23505", message: "duplicate key value violates unique constraint tarefas_modelo_chave_uk" };
      expect((await criarProjeto(novo())).error).toBe("Não foi possível montar o modelo. Tente de novo.");
    });

    it("falha sem código (rede): não apaga nada e leva ao projeto criado", async () => {
      estado.erroRpc = { message: "fetch failed" } as never;
      await expect(criarProjeto(novo())).rejects.toThrow(/REDIRECT \/projetos\//);
      expect(estado.chamadas.filter((c) => c.op === "delete")).toHaveLength(0);
    });

    it("data passada ou perto demais de 2100 barra antes de criar", async () => {
      expect((await criarProjeto(novo({ dataLimite: "2001-01-01" }))).error).toMatch(/já passou/);
      expect((await criarProjeto(novo({ dataLimite: "2100-12-01" }))).error).toMatch(/2100/);
      expect(estado.chamadas).toHaveLength(0);
    });
  });

  describe("aplicarModelo", () => {
    it("lê o prazo do projeto escopado pela família e monta a partir dele, não do formulário", async () => {
      estado.leitura = { data_limite: ANCORA, modelo: null, status: "Ativo" };
      const f = form({ modelo: "casamento", dataLimite: "2030-01-01", householdId: "h2" });
      expect((await aplicarModelo(PROJETO, f)).error).toBeNull();
      expect(estado.chamadas).toEqual([{ tabela: "projetos", op: "select", arg: undefined, filtros: escopo }]);
      expect(estado.rpcs).toEqual([{ nome: "aplicar_modelo", args: aplicacao(ANCORA) }]);
    });

    it.each([
      ["sem prazo", { data_limite: null, modelo: null, status: "Ativo" }, "Defina o prazo do projeto para aplicar um modelo."],
      ["já com modelo", { data_limite: ANCORA, modelo: "reforma", status: "Ativo" }, "Este projeto já tem um modelo: desfaça antes de aplicar outro."],
      ["concluído (aba antiga)", { data_limite: ANCORA, modelo: null, status: "Concluído" }, "Projeto concluído: reabra o projeto para aplicar um modelo."],
      ["prazo já passou", { data_limite: "2001-01-01", modelo: null, status: "Ativo" }, "O prazo do projeto já passou: prorrogue antes de aplicar um modelo."],
      ["que não é da família (ou não existe)", null, "Projeto não encontrado."],
    ])("projeto %s: não chama a rpc", async (_, leitura, msg) => {
      estado.leitura = leitura;
      expect((await aplicarModelo(PROJETO, form({ modelo: "casamento" }))).error).toBe(msg);
      expect(estado.rpcs).toHaveLength(0);
    });

    it.each([
      ["projeto", "1 or 1=1", "casamento", "Projeto inválido."],
      ["modelo", PROJETO, "festa", "Escolha um modelo."],
      ["modelo vazio", PROJETO, "", "Escolha um modelo."],
    ])("%s inválido: nada vai ao banco", async (_, id, modelo, msg) => {
      expect((await aplicarModelo(id, form({ modelo }))).error).toBe(msg);
      expect(estado.chamadas).toHaveLength(0);
      expect(estado.rpcs).toHaveLength(0);
    });

    it("trava da rpc aparece como veio; outro erro vira a mensagem genérica", async () => {
      estado.leitura = { data_limite: ANCORA, modelo: null, status: "Ativo" };
      estado.erroRpc = { code: "P0001", message: "Este projeto já tem um modelo: desfaça antes de aplicar outro." };
      expect((await aplicarModelo(PROJETO, form({ modelo: "casamento" }))).error).toBe(
        "Este projeto já tem um modelo: desfaça antes de aplicar outro.",
      );
      estado.erroRpc = { code: "42501", message: "permission denied for table tarefas" };
      expect((await aplicarModelo(PROJETO, form({ modelo: "casamento" }))).error).toBe("Não foi possível aplicar o modelo.");
    });
  });

  describe("desfazerModelo", () => {
    it("chama desfazer_modelo com a família do contexto", async () => {
      expect((await desfazerModelo(PROJETO)).error).toBeNull();
      expect(estado.rpcs).toEqual([{ nome: "desfazer_modelo", args: { p_projeto_id: PROJETO, p_household_id: "h1" } }]);
      expect(estado.chamadas).toHaveLength(0);
    });

    it("id que não é uuid não vai ao banco", async () => {
      expect((await desfazerModelo("x")).error).toBe("Projeto inválido.");
      expect(estado.rpcs).toHaveLength(0);
    });

    it("trava da rpc aparece como veio", async () => {
      estado.erroRpc = { code: "P0001", message: "Este projeto não tem modelo para desfazer." };
      expect((await desfazerModelo(PROJETO)).error).toBe("Este projeto não tem modelo para desfazer.");
    });
  });
});

describe("data de início do projeto (0036)", () => {
  const insercao = () => estado.chamadas.find((c) => c.tabela === "projetos" && c.op === "insert")?.arg as Record<string, unknown>;
  const atualizacao = () => estado.chamadas.find((c) => c.tabela === "projetos" && c.op === "update")?.arg as Record<string, unknown>;

  it("criar: grava o início; depois do fim, recusa sem gravar; vazio, nem manda a coluna", async () => {
    estado.leitura = { id: PROJETO };
    await criarProjeto(campos({ nome: "Viagem", orcamento: "0", escopo: "casal", dataInicio: "2027-01-10", dataLimite: "2027-01-20" }));
    expect(insercao()).toMatchObject({ data_inicio: "2027-01-10", data_limite: "2027-01-20" });

    estado.chamadas = [];
    const r = await criarProjeto(campos({ nome: "Viagem", orcamento: "0", escopo: "casal", dataInicio: "2027-01-21", dataLimite: "2027-01-20" }));
    expect(r.error).toBe("A data de início precisa ser no máximo a data final.");
    expect(estado.chamadas).toEqual([]);

    await criarProjeto(campos({ nome: "Casa", orcamento: "0", escopo: "casal" }));
    expect(insercao()).not.toHaveProperty("data_inicio");
  });

  it("editar: com o campo, grava (vazio apaga); sem o campo (banco antes da 0036), não mexe", async () => {
    const base = { nome: "Viagem", orcamento: "0", status: "Ativo", dataLimite: "2027-01-20" };
    await editarProjeto(PROJETO, campos({ ...base, dataInicio: "2027-01-10" }));
    expect(atualizacao()).toMatchObject({ data_inicio: "2027-01-10" });
    estado.chamadas = [];
    await editarProjeto(PROJETO, campos({ ...base, dataInicio: "" }));
    expect(atualizacao()).toMatchObject({ data_inicio: null });
    estado.chamadas = [];
    await editarProjeto(PROJETO, campos(base));
    expect(atualizacao()).not.toHaveProperty("data_inicio");
    estado.chamadas = [];
    expect((await editarProjeto(PROJETO, campos({ ...base, dataInicio: "2027-02-01" }))).error).toBe(
      "A data de início precisa ser no máximo a data final.",
    );
    expect(estado.chamadas).toEqual([]);
  });

  it("banco antes da 0036 (coluna ausente): explica o que falta", async () => {
    estado.erro = { code: "PGRST204", message: "Could not find the 'data_inicio' column of 'projetos' in the schema cache" };
    const r = await criarProjeto(campos({ nome: "V", orcamento: "0", escopo: "casal", dataInicio: "2027-01-10" }));
    expect(r.error).toBe("Para a data de início, falta a atualização do banco (0036). Crie sem ela por enquanto.");
  });

  it("data de início fora de 2000–2100 é recusada", async () => {
    expect((await criarProjeto(campos({ nome: "V", orcamento: "0", escopo: "casal", dataInicio: "1999-01-01" }))).error).toBe(
      "Informe uma data entre os anos 2000 e 2100.",
    );
  });
});
