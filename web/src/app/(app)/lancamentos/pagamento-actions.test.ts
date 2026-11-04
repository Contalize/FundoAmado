import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };
type Resolve = (valor: { error: Erro | null }) => unknown;

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  erro: null as null | { code: string; message: string },
  consultas: 0,
  tabela: "",
  updates: [] as Record<string, unknown>[],
  filtros: [] as [string, unknown][],
  revalidados: [] as string[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({
  revalidatePath: (caminho: string) => {
    estado.revalidados.push(caminho);
  },
}));
vi.mock("next/navigation", () => ({ redirect: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      estado.consultas += 1;
      estado.tabela = tabela;
      const cadeia = {
        update: (atualizacao: Record<string, unknown>) => {
          estado.updates.push(atualizacao);
          return cadeia;
        },
        eq: (coluna: string, valor: unknown) => {
          estado.filtros.push([coluna, valor]);
          return cadeia;
        },
        in: (coluna: string, valores: unknown) => {
          estado.filtros.push([coluna, valores]);
          return cadeia;
        },
        or: (expressao: string) => {
          estado.filtros.push(["or", expressao]);
          return cadeia;
        },
        then: (ok: Resolve, ko: (e: unknown) => unknown) =>
          Promise.resolve({ error: estado.erro }).then(ok, ko),
      };
      return cadeia;
    },
  }),
}));

import { marcarComoPago, marcarVariosComoPagos } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";
const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
const erroDoBanco: Erro = { code: "57014", message: "canceling statement due to statement timeout (detalhe interno)" };

beforeEach(() => {
  estado.ctx = ctx;
  estado.erro = null;
  estado.consultas = 0;
  estado.tabela = "";
  estado.updates = [];
  estado.filtros = [];
  estado.revalidados = [];
});

describe("marcarComoPago", () => {
  it("sem sessão: recusa e não consulta o banco", async () => {
    estado.ctx = null;
    expect(await marcarComoPago(ID)).toEqual({ error: "Sessão inválida." });
    expect(estado.consultas).toBe(0);
  });

  it("id que não é uuid: recusa antes de consultar", async () => {
    expect(await marcarComoPago("1 or 1=1")).toEqual({ error: "Lançamento inválido." });
    expect(estado.consultas).toBe(0);
  });

  it("marca só o que é da família E está a pagar, com a data de hoje; quem marca vira o pagador", async () => {
    expect(await marcarComoPago(ID)).toEqual({ error: null });
    expect(estado.tabela).toBe("lancamentos");
    // 1ª: despesa do casal que não é de fixo com "quem paga" combinado → paga e grava quem marcou; 2ª: o resto.
    expect(estado.updates).toEqual([
      { status_pagamento: "Pago", data_pagamento: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), pago_por: "m1" },
      { status_pagamento: "Pago", data_pagamento: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    ]);
    expect(estado.filtros).toEqual([
      ["id", [ID]],
      ["household_id", "h1"],
      ["status_pagamento", "A Pagar"],
      ["resp_type", "casal"],
      ["tipo", "Despesa"],
      ["or", "recorrente_id.is.null,pago_por.is.null"],
      ["id", [ID]],
      ["household_id", "h1"],
      ["status_pagamento", "A Pagar"],
    ]);
    expect(estado.revalidados).toEqual(["/dashboard", "/lancamentos"]);
  });

  it("erro do banco vira mensagem genérica, sem o detalhe interno, e não revalida", async () => {
    estado.erro = erroDoBanco;
    const resultado = await marcarComoPago(ID);
    expect(resultado.error).toBe("Não foi possível marcar como pago. Tente de novo.");
    expect(resultado.error).not.toMatch(/timeout|interno/);
    expect(estado.revalidados).toEqual([]);
  });
});

describe("marcarVariosComoPagos", () => {
  it("sem sessão: recusa", async () => {
    estado.ctx = null;
    expect(await marcarVariosComoPagos([ID])).toEqual({ error: "Sessão inválida." });
    expect(estado.consultas).toBe(0);
  });

  it("descarta o que não é uuid e escopa pela família e por 'A Pagar'", async () => {
    expect(await marcarVariosComoPagos([ID, "x", "' or true --", ID2])).toEqual({ error: null });
    expect(estado.filtros.filter(([coluna]) => coluna === "id" || coluna === "household_id" || coluna === "status_pagamento")).toEqual([
      ["id", [ID, ID2]],
      ["household_id", "h1"],
      ["status_pagamento", "A Pagar"],
      ["id", [ID, ID2]],
      ["household_id", "h1"],
      ["status_pagamento", "A Pagar"],
    ]);
    expect(estado.revalidados).toEqual(["/dashboard", "/lancamentos"]);
  });

  const uuids = (n: number) =>
    Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);

  it("acima de 500 ids: recusa com aviso, sem pagar uma parte em silêncio", async () => {
    expect(await marcarVariosComoPagos(uuids(501))).toEqual({ error: "Marque até 500 de cada vez." });
    expect(estado.consultas).toBe(0);
  });

  it("divide em lotes de 100 ids (a lista vai na URL da consulta)", async () => {
    expect(await marcarVariosComoPagos(uuids(250))).toEqual({ error: null });
    expect(estado.consultas).toBe(6); // duas gravações por lote
    const lotes = estado.filtros.filter(([coluna]) => coluna === "id").map(([, v]) => (v as string[]).length);
    expect(lotes).toEqual([100, 100, 100, 100, 50, 50]);
    expect(estado.revalidados).toEqual(["/dashboard", "/lancamentos"]);
  });

  it("o que não é lista: recusa antes de consultar", async () => {
    expect(await marcarVariosComoPagos("não é lista" as unknown as string[])).toEqual({ error: "Lançamentos inválidos." });
    expect(estado.consultas).toBe(0);
  });

  it("nenhum id válido: não faz nada e não é erro", async () => {
    expect(await marcarVariosComoPagos(["x", ""])).toEqual({ error: null });
    expect(estado.consultas).toBe(0);
  });

  it("erro do banco vira mensagem genérica", async () => {
    estado.erro = erroDoBanco;
    const resultado = await marcarVariosComoPagos([ID]);
    expect(resultado.error).toBe("Não foi possível marcar como pagas. Tente de novo.");
    expect(estado.revalidados).toEqual([]);
  });
});
