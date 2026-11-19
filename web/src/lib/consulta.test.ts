import { describe, expect, it } from "vitest";
import type { PostgrestError } from "@supabase/supabase-js";
import { ausenteNoBanco, carregarContas, diasNoVermelhoPorConta, faturasAteData, todasAsLinhas, type ContaComSaldo } from "./consulta";

// Cliente falso que responde por tabela e anota a faixa pedida (range) de cada consulta.
function clientePorTabela(respostas: Record<string, (faixa: [number, number] | null) => { data: unknown; error: unknown }>) {
  const faixas: Record<string, [number, number][]> = {};
  const cliente = {
    from: (tabela: string) => {
      let faixa: [number, number] | null = null;
      const consulta: Record<string, unknown> = {};
      for (const m of ["select", "eq", "not", "lte", "gte", "in", "or", "order", "returns"]) consulta[m] = () => consulta;
      consulta.range = (de: number, ate: number) => {
        faixa = [de, ate];
        (faixas[tabela] ??= []).push(faixa);
        return consulta;
      };
      consulta.then = (ok: (v: unknown) => unknown) => Promise.resolve(respostas[tabela](faixa)).then(ok);
      return consulta;
    },
  };
  return { supabase: cliente as never, faixas };
}

describe("faturasAteData (QUA-11, LOG-25)", () => {
  const compra = (id: number, cartao_id: string, data_pagamento: string, valor: number) => ({ id: `l${id}`, cartao_id, data_pagamento, valor });

  it("uma linha por cartão e vencimento, somada em centavos, em ordem de vencimento", async () => {
    const { supabase } = clientePorTabela({
      lancamentos: () => ({
        data: [compra(1, "c1", "2026-12-05", 0.1), compra(2, "c1", "2026-12-05", 0.2), compra(3, "c2", "2026-11-25", 50)],
        error: null,
      }),
      cartoes: () => ({ data: [{ id: "c1", nome: "Nubank" }, { id: "c2", nome: "Inter" }], error: null }),
    });
    const r = await faturasAteData(supabase, "h1", "2026-12-10");
    expect(r.faturas).toEqual([
      { cartaoId: "c2", cartao: "Inter", vencimento: "2026-11-25", total: 50 },
      { cartaoId: "c1", cartao: "Nubank", vencimento: "2026-12-05", total: 0.3 },
    ]);
    expect([...r.idsDeCartao]).toEqual(["l1", "l2", "l3"]);
  });

  it("compra no cartão que a pessoa não vê (o pessoal do outro): sai da lista sem virar fatura", async () => {
    const { supabase } = clientePorTabela({
      lancamentos: () => ({ data: [compra(1, "outro", "2026-12-05", 10)], error: null }),
      cartoes: () => ({ data: [], error: null }),
    });
    const r = await faturasAteData(supabase, "h1", "2026-12-10");
    expect(r.faturas).toEqual([]);
    expect(r.idsDeCartao.has("l1")).toBe(true);
  });

  it("mais de 1000 compras: lê todas as páginas, sem corte calado", async () => {
    const pagina = (de: number, n: number) => Array.from({ length: n }, (_, i) => compra(de + i, "c1", "2026-12-05", 1));
    const { supabase, faixas } = clientePorTabela({
      lancamentos: (faixa) => ({ data: faixa![0] === 0 ? pagina(0, 1000) : pagina(1000, 5), error: null }),
      cartoes: () => ({ data: [{ id: "c1", nome: "Nubank" }], error: null }),
    });
    const r = await faturasAteData(supabase, "h1", "2026-12-10");
    expect(faixas.lancamentos).toEqual([[0, 999], [1000, 1999]]);
    expect(r.faturas[0].total).toBe(1005);
  });

  it("falha do banco: volta vazio (é auxiliar)", async () => {
    const { supabase } = clientePorTabela({
      lancamentos: () => ({ data: null, error: { code: "57014", message: "timeout" } }),
      cartoes: () => ({ data: [], error: null }),
    });
    expect(await faturasAteData(supabase, "h1", "2026-12-10")).toEqual({ faturas: [], idsDeCartao: new Set() });
  });
});

describe("diasNoVermelhoPorConta (QUA-11)", () => {
  const conta = (id: string, saldo: number) => ({ id, saldo }) as ContaComSaldo;

  it("sem conta negativa, nem consulta", async () => {
    const { supabase } = clientePorTabela({});
    expect((await diasNoVermelhoPorConta(supabase, "h1", [conta("a", 10)], "2026-11-19")).size).toBe(0);
  });

  it("conta os dias no vermelho com lançamentos e transferências do mês", async () => {
    const { supabase } = clientePorTabela({
      // -100 hoje; entrou 50 de transferência ontem e saiu 300 no dia 15: no vermelho de 15 a 19 = 5 dias.
      lancamentos: () => ({ data: [{ conta_id: "a", tipo: "Despesa", valor: 300, data: "2026-11-15", data_pagamento: null }], error: null }),
      transferencias: () => ({ data: [{ conta_origem: "x", conta_destino: "a", valor: 50, data: "2026-11-18" }], error: null }),
    });
    const r = await diasNoVermelhoPorConta(supabase, "h1", [conta("a", -100), conta("b", 5)], "2026-11-19");
    expect([...r]).toEqual([["a", 5]]);
  });

  it("falha do banco: mapa vazio, sem quebrar o Início", async () => {
    const { supabase } = clientePorTabela({
      lancamentos: () => ({ data: null, error: { code: "57014", message: "timeout" } }),
      transferencias: () => ({ data: [], error: null }),
    });
    expect((await diasNoVermelhoPorConta(supabase, "h1", [conta("a", -1)], "2026-11-19")).size).toBe(0);
  });
});

// Cliente falso: só a cadeia from().select().eq().order().returns() e rpc().
function clienteDeContas(
  lista: { data: unknown; error: { code: string; message: string } | null },
  saldos: { data: unknown; error: { code: string; message: string } | null },
) {
  const consulta = { select: () => consulta, eq: () => consulta, order: () => consulta, returns: async () => lista };
  return { from: () => consulta, rpc: async () => saldos } as never;
}

describe("carregarContas", () => {
  const conta = { id: "c1", nome: "Nubank", saldo_inicial: 100 };

  it("junta a conta com o saldo calculado pelo banco", async () => {
    const supabase = clienteDeContas(
      { data: [conta], error: null },
      { data: [{ conta_id: "c1", saldo: "1234.5" }], error: null },
    );
    const { disponivel, contas } = await carregarContas(supabase, "h1");
    expect(disponivel).toBe(true);
    expect(contas[0].saldo).toBe(1234.5);
  });

  it("sem linha de saldo, vale o saldo inicial", async () => {
    const supabase = clienteDeContas({ data: [conta], error: null }, { data: [], error: null });
    expect((await carregarContas(supabase, "h1")).contas[0].saldo).toBe(100);
  });

  it("antes da 0008 (tabela ausente) devolve indisponível em vez de quebrar", async () => {
    const ausente = { code: "PGRST205", message: "Could not find the table 'public.contas'" };
    const supabase = clienteDeContas({ data: null, error: ausente }, { data: null, error: { ...ausente, code: "PGRST202" } });
    expect(await carregarContas(supabase, "h1")).toEqual({ disponivel: false, contas: [] });
  });

  it("outra falha do banco quebra: nunca vira 'sem contas'", async () => {
    const supabase = clienteDeContas(
      { data: null, error: { code: "57014", message: "timeout" } },
      { data: [], error: null },
    );
    await expect(carregarContas(supabase, "h1")).rejects.toThrow("timeout");
  });
});

// Páginas de 3 linhas, como o banco devolve no máximo `limite` por consulta.
function fonte(total: number) {
  const todas = Array.from({ length: total }, (_, i) => i);
  const chamadas: [number, number][] = [];
  const pagina = async (de: number, ate: number) => {
    chamadas.push([de, ate]);
    return { data: todas.slice(de, ate + 1), error: null };
  };
  return { pagina, chamadas };
}

describe("todasAsLinhas", () => {
  it("junta as páginas até a última vir incompleta", async () => {
    const { pagina, chamadas } = fonte(7);
    expect(await todasAsLinhas(pagina, 3)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(chamadas).toEqual([
      [0, 2],
      [3, 5],
      [6, 8],
    ]);
  });

  it("total exato em páginas cheias ainda faz uma consulta vazia para ter certeza", async () => {
    const { pagina, chamadas } = fonte(6);
    expect(await todasAsLinhas(pagina, 3)).toHaveLength(6);
    expect(chamadas).toHaveLength(3);
  });

  it("uma página só quando cabe", async () => {
    const { pagina, chamadas } = fonte(2);
    expect(await todasAsLinhas(pagina, 3)).toEqual([0, 1]);
    expect(chamadas).toHaveLength(1);
  });

  it("falha do banco quebra em vez de devolver dado pela metade", async () => {
    const pagina = async () => ({ data: null, error: { code: "x", message: "queda" } as PostgrestError });
    await expect(todasAsLinhas(pagina, 3)).rejects.toThrow("queda");
  });

  it("para num teto de páginas em vez de rodar sem fim", async () => {
    const infinita = async (de: number, ate: number) => ({
      data: Array.from({ length: ate - de + 1 }, () => 1),
      error: null,
    });
    await expect(todasAsLinhas(infinita, 3, 4)).rejects.toThrow();
  });
});

describe("ausenteNoBanco", () => {
  const erro = (code: string) => ({ code, message: "", details: "", hint: "" }) as PostgrestError;

  it("tabela, função ou coluna que ainda não existe (migration não aplicada)", () => {
    for (const code of ["PGRST205", "PGRST202", "42P01", "42883"]) expect(ausenteNoBanco(erro(code))).toBe(true);
  });

  it("outra falha (ou nenhuma) não conta como ausente", () => {
    expect(ausenteNoBanco(erro("42501"))).toBe(false);
    expect(ausenteNoBanco(null)).toBe(false);
  });
});
