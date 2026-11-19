import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  erro: null as Erro | null, // resultado de qualquer escrita ou rpc
  chamadas: [] as { tabela: string; op: string; arg: unknown; filtros: [string, unknown][] }[],
  rpcs: [] as { nome: string; args: unknown }[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (nome: string, args: unknown) => {
      estado.rpcs.push({ nome, args });
      return { data: null, error: estado.erro };
    },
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
          if (prop === "insert") {
            return (arg: unknown) => {
              chamada.op = "insert";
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

import { excluirAcerto, registrarAcerto, salvarPartes } from "./actions";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FORA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ACERTO = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ctx = { userId: "u1", householdId: "h1", memberId: A, members: [{ id: A }, { id: B }] };

const form = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
};
const acerto = (extra: Record<string, string> = {}) =>
  form({ de: B, para: A, valor: "150,50", data: "2026-11-04", ...extra });

beforeEach(() => {
  estado.ctx = ctx;
  estado.erro = null;
  estado.chamadas = [];
  estado.rpcs = [];
});

describe("sem sessão", () => {
  it("nenhuma action vai ao banco", async () => {
    estado.ctx = null;
    expect((await registrarAcerto(acerto())).error).toBe("Sua sessão expirou. Entre de novo.");
    expect((await excluirAcerto(ACERTO)).error).toBe("Sua sessão expirou. Entre de novo.");
    expect((await salvarPartes(form({ [`parte_${A}`]: "50", [`parte_${B}`]: "50" }))).error).toBe("Sua sessão expirou. Entre de novo.");
    expect(estado.chamadas).toHaveLength(0);
    expect(estado.rpcs).toHaveLength(0);
  });
});

describe("registrarAcerto", () => {
  it("grava a família e o autor do contexto, não do formulário; aceita vírgula", async () => {
    const r = await registrarAcerto(acerto({ household_id: "outra", created_by: "outro" }));
    expect(r.error).toBeNull();
    expect(estado.chamadas).toEqual([
      {
        tabela: "acertos",
        op: "insert",
        arg: { household_id: "h1", de_membro: B, para_membro: A, valor: 150.5, data: "2026-11-04", created_by: "u1" },
        filtros: [],
      },
    ]);
  });

  it.each([
    ["1.500,00", 1500],
    ["1.250,90", 1250.9],
    ["1.500", 1500],
    ["R$ 25.000", 25000],
  ])("valor com milhar no padrão brasileiro: %s vira %d (NAV-01)", async (valor, esperado) => {
    expect((await registrarAcerto(acerto({ valor }))).error).toBeNull();
    expect(estado.chamadas[0].arg).toMatchObject({ valor: esperado });
  });

  it.each([
    ["membro de fora", { de: FORA }],
    ["a mesma pessoa dos dois lados", { para: B }],
    ["valor zero", { valor: "0" }],
    ["valor com 3 casas", { valor: "10,005" }],
    ["valor negativo", { valor: "-5" }],
    ["data inválida", { data: "04/11/2026" }],
  ])("%s: falha sem insert", async (_, extra) => {
    expect((await registrarAcerto(acerto(extra))).error).toBeTruthy();
    expect(estado.chamadas).toHaveLength(0);
  });

  it("erro do banco não vaza detalhe", async () => {
    estado.erro = { code: "23503", message: "violates foreign key constraint acertos_de_familia_fk" };
    expect((await registrarAcerto(acerto())).error).toBe("Não foi possível registrar o acerto.");
  });
});

describe("excluirAcerto", () => {
  it("escopa pela família do contexto", async () => {
    expect((await excluirAcerto(ACERTO)).error).toBeNull();
    expect(estado.chamadas[0]).toMatchObject({
      tabela: "acertos",
      op: "delete",
      filtros: [
        ["id", ACERTO],
        ["household_id", "h1"],
      ],
    });
  });

  it("id que não é uuid não vai ao banco", async () => {
    expect((await excluirAcerto("1 or 1=1")).error).toBe("Acerto inválido.");
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("salvarPartes", () => {
  it("manda a parte de cada membro do contexto para a RPC", async () => {
    const r = await salvarPartes(form({ [`parte_${A}`]: "66.67", [`parte_${B}`]: "33.33", [`parte_${FORA}`]: "0" }));
    expect(r.error).toBeNull();
    expect(estado.rpcs).toEqual([{ nome: "definir_partes", args: { p_membros: [A, B], p_partes: [66.67, 33.33] } }]);
  });

  it.each([
    ["soma 99,99", { [`parte_${A}`]: "66.66", [`parte_${B}`]: "33.33" }],
    ["soma 110", { [`parte_${A}`]: "60", [`parte_${B}`]: "50" }],
    ["parte de alguém ausente", { [`parte_${A}`]: "100" }],
    ["parte fora de 0 a 100", { [`parte_${A}`]: "120", [`parte_${B}`]: "-20" }],
  ])("%s: nenhuma rpc", async (_, campos) => {
    expect((await salvarPartes(form(campos))).error).toBeTruthy();
    expect(estado.rpcs).toHaveLength(0);
  });

  it("a mensagem da RPC (P0001) chega à tela", async () => {
    estado.erro = { code: "P0001", message: "Informe a parte de cada pessoa da família." };
    const r = await salvarPartes(form({ [`parte_${A}`]: "50", [`parte_${B}`]: "50" }));
    expect(r.error).toBe("Informe a parte de cada pessoa da família.");
  });
});
