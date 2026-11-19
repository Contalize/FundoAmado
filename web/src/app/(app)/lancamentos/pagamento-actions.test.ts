import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };
type Resolve = (valor: { error: Erro | null; data: unknown }) => unknown;

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  erro: null as null | { code: string; message: string },
  // O que a leitura do estado anterior (select) devolve.
  linhas: [] as Record<string, unknown>[],
  // O que os updates devolvem (select("id") depois do update). Sem valor, é o mesmo que a leitura.
  atualizadas: null as null | Record<string, unknown>[],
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
      let eUpdate = false;
      const cadeia = {
        update: (atualizacao: Record<string, unknown>) => {
          estado.updates.push(atualizacao);
          eUpdate = true;
          return cadeia;
        },
        select: () => cadeia,
        returns: () => cadeia,
        eq: (coluna: string, valor: unknown) => {
          estado.filtros.push([coluna, valor]);
          return cadeia;
        },
        is: (coluna: string, valor: unknown) => {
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
          Promise.resolve({ error: estado.erro, data: eUpdate ? (estado.atualizadas ?? estado.linhas) : estado.linhas }).then(ok, ko),
      };
      return cadeia;
    },
  }),
}));

import { desfazerPagamentos, marcarComoPago, marcarVariosComoPagos } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";
const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
const erroDoBanco: Erro = { code: "57014", message: "canceling statement due to statement timeout (detalhe interno)" };

beforeEach(() => {
  estado.ctx = ctx;
  estado.erro = null;
  estado.linhas = [];
  estado.atualizadas = null;
  estado.consultas = 0;
  estado.tabela = "";
  estado.updates = [];
  estado.filtros = [];
  estado.revalidados = [];
});

describe("marcarComoPago", () => {
  it("sem sessão: recusa e não consulta o banco", async () => {
    estado.ctx = null;
    expect(await marcarComoPago(ID)).toEqual({ error: "Sua sessão expirou. Entre de novo." });
    expect(estado.consultas).toBe(0);
  });

  it("id que não é uuid: recusa antes de consultar", async () => {
    expect(await marcarComoPago("1 or 1=1")).toEqual({ error: "Lançamento inválido." });
    expect(estado.consultas).toBe(0);
  });

  it("marca só o que é da família E está a pagar, com a data de hoje; quem marca vira o pagador", async () => {
    // O que será sobrescrito volta ao cliente, para o Desfazer.
    estado.linhas = [{ id: ID, data_pagamento: "2026-11-10", pago_por: null }];
    expect(await marcarComoPago(ID)).toEqual({
      error: null,
      anteriores: [{ id: ID, data_pagamento: "2026-11-10", pago_por: null }],
    });
    expect(estado.tabela).toBe("lancamentos");
    // 1ª: despesa do casal que não é de fixo com "quem paga" combinado → paga e grava quem marcou; 2ª: o resto.
    expect(estado.updates).toEqual([
      { status_pagamento: "Pago", data_pagamento: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), pago_por: "m1" },
      { status_pagamento: "Pago", data_pagamento: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    ]);
    expect(estado.filtros).toEqual([
      // leitura do estado anterior, com o mesmo escopo
      ["id", [ID]],
      ["household_id", "h1"],
      ["status_pagamento", "A Pagar"],
      ["cartao_id", null],
      ["id", [ID]],
      ["household_id", "h1"],
      ["status_pagamento", "A Pagar"],
      ["cartao_id", null],
      ["resp_type", "casal"],
      ["tipo", "Despesa"],
      ["or", "recorrente_id.is.null,pago_por.is.null"],
      ["id", [ID]],
      ["household_id", "h1"],
      ["status_pagamento", "A Pagar"],
      ["cartao_id", null],
    ]);
    expect(estado.revalidados).toEqual(["/dashboard", "/lancamentos"]);
  });

  it("compra no cartão não é paga uma a uma: a leitura e as duas gravações ficam fora dela (sai com a fatura)", async () => {
    await marcarComoPago(ID);
    const porConsulta = estado.filtros.filter(([coluna]) => coluna === "household_id").length;
    expect(estado.filtros.filter(([coluna, valor]) => coluna === "cartao_id" && valor === null)).toHaveLength(porConsulta);
    expect(porConsulta).toBe(3);
  });

  it("conta que outra pessoa pagou no meio não entra no Desfazer (o update não a tocou)", async () => {
    estado.linhas = [{ id: ID, data_pagamento: "2026-11-10", pago_por: null }];
    estado.atualizadas = [];
    expect(await marcarComoPago(ID)).toEqual({ error: null, anteriores: [] });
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
    expect(await marcarVariosComoPagos([ID])).toEqual({ error: "Sua sessão expirou. Entre de novo." });
    expect(estado.consultas).toBe(0);
  });

  it("descarta o que não é uuid e escopa pela família e por 'A Pagar'", async () => {
    expect(await marcarVariosComoPagos([ID, "x", "' or true --", ID2])).toEqual({ error: null, anteriores: [] });
    expect(estado.filtros.filter(([coluna]) => coluna === "id" || coluna === "household_id" || coluna === "status_pagamento")).toEqual([
      ["id", [ID, ID2]],
      ["household_id", "h1"],
      ["status_pagamento", "A Pagar"],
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
    expect(await marcarVariosComoPagos(uuids(250))).toEqual({ error: null, anteriores: [] });
    expect(estado.consultas).toBe(9); // por lote: uma leitura do estado anterior e duas gravações
    const lotes = estado.filtros.filter(([coluna]) => coluna === "id").map(([, v]) => (v as string[]).length);
    expect(lotes).toEqual([100, 100, 100, 100, 100, 100, 50, 50, 50]);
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

describe("desfazerPagamentos", () => {
  const comMembro = { ...ctx, members: [{ id: "m1" }] };
  const anterior = (id: string, data: string | null = "2026-11-10", por: string | null = null) => ({
    id,
    data_pagamento: data,
    pago_por: por,
  });

  it("sem sessão: recusa e não consulta o banco", async () => {
    estado.ctx = null;
    expect(await desfazerPagamentos([anterior(ID)])).toEqual({ error: "Sua sessão expirou. Entre de novo." });
    expect(estado.consultas).toBe(0);
  });

  it("entrada forjada (não é lista, id ruim, pagador de fora da família): recusa antes de consultar", async () => {
    estado.ctx = comMembro;
    const invalido = { error: "Pagamentos inválidos." };
    expect(await desfazerPagamentos("x" as unknown as [])).toEqual(invalido);
    expect(await desfazerPagamentos([anterior("1 or 1=1")])).toEqual(invalido);
    expect(await desfazerPagamentos([anterior(ID, null, "outro-membro")])).toEqual(invalido);
    expect(estado.consultas).toBe(0);
  });

  it("devolve a 'A Pagar' com a data e o pagador de antes, só o que está Pago e é da família", async () => {
    estado.ctx = comMembro;
    estado.linhas = [{ id: ID }];
    expect(await desfazerPagamentos([anterior(ID, "2026-11-10", "m1")])).toEqual({ error: null });
    expect(estado.updates).toEqual([{ status_pagamento: "A Pagar", data_pagamento: "2026-11-10", pago_por: "m1" }]);
    expect(estado.filtros).toEqual([
      ["id", [ID]],
      ["household_id", "h1"],
      ["status_pagamento", "Pago"],
      // só reabre o que foi pago hoje: o Desfazer dura segundos
      ["data_pagamento", expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)],
    ]);
    expect(estado.revalidados).toEqual(["/dashboard", "/lancamentos"]);
  });

  it("agrupa por data e pagador: um update por combinação", async () => {
    estado.ctx = comMembro;
    estado.linhas = [{ id: ID }, { id: ID2 }, { id: "33333333-3333-4333-8333-333333333333" }];
    await desfazerPagamentos([anterior(ID, "2026-11-10"), anterior(ID2, "2026-11-10"), anterior("33333333-3333-4333-8333-333333333333", null)]);
    expect(estado.updates).toHaveLength(2);
    expect(estado.filtros.filter(([c]) => c === "id").map(([, v]) => (v as string[]).length)).toEqual([2, 1]);
  });

  it("nenhuma conta reaberta (já mudou): não diz que desfez", async () => {
    estado.ctx = comMembro;
    estado.linhas = [];
    const resultado = await desfazerPagamentos([anterior(ID)]);
    expect(resultado.error).toMatch(/já tinham mudado/);
  });

  it("erro do banco vira mensagem genérica, sem o detalhe interno", async () => {
    estado.ctx = comMembro;
    estado.erro = erroDoBanco;
    const resultado = await desfazerPagamentos([anterior(ID)]);
    expect(resultado.error).toMatch(/Não foi possível desfazer/);
    expect(resultado.error).not.toMatch(/timeout|interno/);
  });
});
