import { describe, expect, it } from "vitest";
import type { PostgrestError } from "@supabase/supabase-js";
import { ausenteNoBanco, carregarContas, todasAsLinhas } from "./consulta";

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
