import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  tabelas: {} as Record<string, unknown[]>, // resposta de cada select, por tabela
  inserts: [] as { tabela: string; linha: Record<string, unknown> }[],
  deletes: [] as string[],
  rpcs: [] as { nome: string; args: Record<string, unknown> }[],
  rpcErros: {} as Record<string, Erro | null>,
  modulos: null as unknown,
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
    auth: {
      updateUser: async ({ data }: { data: { modulos: unknown } }) => {
        estado.modulos = data.modulos;
        return { error: null };
      },
      refreshSession: async () => ({ error: null }),
      signOut: async () => ({ error: null }),
    },
    rpc: async (nome: string, args: Record<string, unknown>) => {
      estado.rpcs.push({ nome, args });
      return { error: estado.rpcErros[nome] ?? null };
    },
    from: (tabela: string) => {
      let op = "select";
      let linha: Record<string, unknown> = {};
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              if (op === "insert") {
                estado.inserts.push({ tabela, linha });
                return Promise.resolve({ data: { id: `novo-${tabela}` }, error: null }).then(ok, ko);
              }
              if (op === "delete") {
                estado.deletes.push(tabela);
                return Promise.resolve({ data: null, error: null }).then(ok, ko);
              }
              return Promise.resolve({ data: estado.tabelas[tabela] ?? [], error: null }).then(ok, ko);
            };
          }
          if (prop === "insert") {
            return (l: Record<string, unknown>) => {
              op = "insert";
              linha = l;
              return proxy;
            };
          }
          if (prop === "delete") {
            return () => {
              op = "delete";
              return proxy;
            };
          }
          return () => proxy; // select, eq, order, returns, single…
        },
      });
      return proxy;
    },
  }),
}));

import { concluirPrimeiroAcesso } from "./actions";

const form = (pares: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of pares) f.append(k, v);
  return f;
};
const inicial = { error: null };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-12T15:00:00Z"));
  estado.ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }] };
  estado.tabelas = {
    household_members: [{ id: "m1", parte_pct: null }],
    formas_pagamento: [
      { id: "f-pix", nome: "Pix" },
      { id: "f-bol", nome: "Boleto" },
    ],
    categorias: [{ id: "c-luz", nome: "Moradia - Luz" }],
  };
  estado.inserts = [];
  estado.deletes = [];
  estado.rpcs = [];
  estado.rpcErros = {};
  estado.modulos = null;
});

describe("concluirPrimeiroAcesso", () => {
  it("cria a categoria que falta, os fixos, o projeto pelo modelo e só então grava os módulos", async () => {
    estado.ctx = { ...estado.ctx, members: [{ id: "m1" }, { id: "m2" }] };
    estado.tabelas.household_members = [
      { id: "m1", parte_pct: 50 },
      { id: "m2", parte_pct: 50 },
    ];
    const f = form([
      ["momento", "contas"],
      ["momento", "casamento"],
      ["data_casamento", "2027-09-10"],
      ["fixo", "aluguel"],
      ["valor_aluguel", "2.000,00"],
      ["fixo", "luz"],
      ["valor_luz", "150"],
      ["dia_luz", "5"],
    ]);
    await expect(concluirPrimeiroAcesso(inicial, f)).rejects.toThrow("REDIRECT /dashboard");

    expect(estado.inserts.map((i) => i.tabela)).toEqual(["categorias", "recorrentes", "recorrentes", "projetos"]);
    expect(estado.inserts[0].linha).toMatchObject({ nome: "Moradia - Aluguel", nivel1: "Despesa Fixa" });
    expect(estado.inserts[1].linha).toMatchObject({
      descricao: "Aluguel",
      categoria_id: "novo-categorias",
      forma_pagamento_id: "f-bol",
      valor: 2000,
      dia_vencimento: 10,
      resp_type: "casal",
      pago_por: "m1",
    });
    expect(estado.inserts[2].linha).toMatchObject({ descricao: "Luz", categoria_id: "c-luz", dia_vencimento: 5 });
    expect(estado.inserts[3].linha).toMatchObject({ nome: "Casamento", data_limite: "2027-09-10", resp_type: "casal" });
    expect(estado.rpcs.map((r) => r.nome)).toEqual(["aplicar_modelo"]);
    expect(estado.modulos).toEqual(["planejar", "mercado", "projetos", "tarefas"]);
  });

  it("quem entra por convite não duplica fixo nem projeto que a família já tem", async () => {
    estado.tabelas.recorrentes = [{ descricao: "Aluguel" }];
    estado.tabelas.projetos = [{ modelo: "casamento" }];
    const f = form([
      ["momento", "casamento"],
      ["fixo", "aluguel"],
      ["valor_aluguel", "2000"],
    ]);
    await expect(concluirPrimeiroAcesso(inicial, f)).rejects.toThrow("REDIRECT /dashboard");
    expect(estado.inserts).toHaveLength(0);
    expect(estado.modulos).toEqual(["planejar", "projetos", "tarefas"]);
  });

  it("modelo recusado: o projeto vazio sai e os módulos não são gravados (reenviar refaz)", async () => {
    estado.rpcErros.aplicar_modelo = { code: "P0001", message: "Projeto já tem modelo." };
    const r = await concluirPrimeiroAcesso(inicial, form([["momento", "viagem"], ["data_viagem", "2027-01-20"]]));
    expect(r.error).toBe("Projeto já tem modelo.");
    expect(estado.deletes).toEqual(["projetos"]);
    expect(estado.modulos).toBeNull();
  });

  it("resposta inválida não grava nada", async () => {
    const r = await concluirPrimeiroAcesso(inicial, form([["fixo", "agua"]]));
    expect(r.error).toBe("Informe o valor de Água.");
    expect(estado.inserts).toHaveLength(0);
    expect(estado.modulos).toBeNull();
  });

  it("com 2 pessoas e sem parte combinada, proporcional grava as partes", async () => {
    estado.ctx = { ...estado.ctx, members: [{ id: "m1" }, { id: "m2" }] };
    estado.tabelas.household_members = [
      { id: "m1", parte_pct: null },
      { id: "m2", parte_pct: null },
    ];
    const f = form([
      ["divisao", "proporcional"],
      ["parte_m1", "60"],
      ["parte_m2", "40"],
    ]);
    await expect(concluirPrimeiroAcesso(inicial, f)).rejects.toThrow("REDIRECT /dashboard");
    expect(estado.rpcs).toEqual([{ nome: "definir_partes", args: { p_membros: ["m1", "m2"], p_partes: [60, 40] } }]);
  });
});
