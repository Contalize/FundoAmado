import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  erro: null as Erro | null, // resultado de qualquer escrita
  chamadas: [] as { tabela: string; op: string; arg: unknown; filtros: [string, unknown][] }[],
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
      const chamada = { tabela, op: "select", arg: undefined as unknown, filtros: [] as [string, unknown][] };
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              estado.chamadas.push(chamada);
              return Promise.resolve({ data: null, error: estado.erro }).then(ok, ko);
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

import { concluirProjeto, criarProjeto, editarProjeto, excluirProjeto, prorrogarPrazo } from "./actions";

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
  estado.chamadas = [];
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
