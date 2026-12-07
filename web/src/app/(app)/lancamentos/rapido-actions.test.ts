import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  leituras: {} as Record<string, { data: unknown; error: Erro | null }>,
  inserts: [] as Record<string, unknown>[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      let linha: Record<string, unknown> | null = null;
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              if (linha) {
                estado.inserts.push(linha);
                return Promise.resolve({ data: { id: "novo" }, error: null }).then(ok, ko);
              }
              return Promise.resolve(estado.leituras[tabela] ?? { data: [], error: null }).then(ok, ko);
            };
          }
          if (prop === "insert") {
            return (l: Record<string, unknown>) => {
              linha = l;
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

import { lancarGastoRapidoTextoLivre } from "./rapido-actions";

const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }, { id: "m2" }] };

beforeEach(() => {
  estado.ctx = ctx;
  estado.inserts = [];
  estado.leituras = {
    categorias: { data: [{ id: "c1", household_id: "h1", nome: "Alimentação", nivel1: "Despesa Variável", nivel2: null }], error: null },
    formas_pagamento: { data: [{ id: "f1", household_id: "h1", nome: "Pix" }], error: null },
    lancamentos: { data: [], error: null },
  };
});

describe("lancarGastoRapidoTextoLivre", () => {
  it("grava com família e autor do contexto", async () => {
    const r = await lancarGastoRapidoTextoLivre("Padaria 45,90");
    expect(r).toMatchObject({ error: null, id: "novo", valor: 45.9 });
    expect(estado.inserts[0]).toMatchObject({ household_id: "h1", created_by: "u1", valor: 45.9, resp_type: "member" });
  });

  it("falha ao ler categorias, formas ou o histórico: não grava nem culpa o cadastro (LOG-14)", async () => {
    for (const tabela of ["categorias", "formas_pagamento", "lancamentos"]) {
      estado.leituras[tabela] = { data: null, error: { code: "57014", message: "timeout" } };
      const r = await lancarGastoRapidoTextoLivre("Padaria 45,90");
      expect(r.error).toBe("Não foi possível salvar o lançamento rápido.");
      estado.leituras[tabela] = { data: tabela === "lancamentos" ? [] : (estado.leituras[tabela].data ?? []), error: null };
    }
    expect(estado.inserts).toEqual([]);
  });

  it("passa pelas regras do formulário: valor acima do teto e descrição longa voltam com erro (QUA-10)", async () => {
    expect((await lancarGastoRapidoTextoLivre("Casa 99999999999")).error).toBe("Valor acima do limite.");
    expect((await lancarGastoRapidoTextoLivre(`${"a".repeat(201)} 10,00`)).error).toBe(
      "A descrição pode ter até 200 caracteres.",
    );
    expect(estado.inserts).toEqual([]);
  });

  it("valor do histórico com sobra de ponto flutuante é arredondado ao centavo", async () => {
    estado.leituras.lancamentos = {
      data: [{ descricao: "Luz", categoria_id: "c1", forma_pagamento_id: "f1", tipo: "Despesa", valor: 120.30000000000001 }],
      error: null,
    };
    await lancarGastoRapidoTextoLivre("Luz");
    expect(estado.inserts[0]).toMatchObject({ valor: 120.3 });
  });

  it("valor do campo próprio vale, mesmo com outro R$ na descrição (o botão mostra o que se grava)", async () => {
    const r = await lancarGastoRapidoTextoLivre("Presente R$ 50 pra mãe", "Despesa", "meu", "30");
    expect(r).toMatchObject({ error: null, valor: 30 });
    expect(estado.inserts[0]).toMatchObject({ valor: 30 });
    // Número da descrição não é comido quando o valor vem do campo: "2 pães" segue "2 pães".
    await lancarGastoRapidoTextoLivre("2 pães", "Despesa", "meu", "10,50");
    expect(estado.inserts[1]).toMatchObject({ valor: 10.5, descricao: "2 pães" });
  });

  it("valor malformado no campo é recusado, não vira outro número", async () => {
    for (const v of ["1,2,3", "0,001", "abc", "-5", "1.2.3,4", "012.345"]) {
      expect((await lancarGastoRapidoTextoLivre("Uber 24", "Despesa", "meu", v)).error).toBe(
        "Valor inválido. Use só números, ex.: 45,90.",
      );
    }
    expect(estado.inserts).toEqual([]);
    await lancarGastoRapidoTextoLivre("Aluguel", "Despesa", "meu", "1.234,56");
    expect(estado.inserts[0]).toMatchObject({ valor: 1234.56 });
  });

  it("compra no crédito escrita na hora é recusada e aponta para o Detalhar (sem fatura no rápido)", async () => {
    estado.leituras.formas_pagamento = {
      data: [
        { id: "f1", household_id: "h1", nome: "Pix" },
        { id: "f2", household_id: "h1", nome: "Cartão de crédito" },
      ],
      error: null,
    };
    const r = await lancarGastoRapidoTextoLivre("Jantar cartão de crédito", "Despesa", "meu", "80");
    expect(r.error).toBe("Compra no cartão de crédito vai pela fatura: use Detalhar.");
    expect(r).toMatchObject({ detalhar: true });
    expect(estado.inserts).toEqual([]);
  });

  it("crédito só no histórico não trava: cai numa forma que não é de cartão", async () => {
    estado.leituras.formas_pagamento = {
      data: [
        { id: "f2", household_id: "h1", nome: "Cartão de crédito" },
        { id: "f3", household_id: "h1", nome: "Dinheiro" },
      ],
      error: null,
    };
    estado.leituras.lancamentos = {
      data: [{ descricao: "Jantar", categoria_id: "c1", forma_pagamento_id: "f2", tipo: "Despesa", valor: 80 }],
      error: null,
    };
    const r = await lancarGastoRapidoTextoLivre("Jantar", "Despesa", "meu", "80");
    expect(r.error).toBeNull();
    expect(estado.inserts[0]).toMatchObject({ forma_pagamento_id: "f3" });
  });

  it("entrada que não é texto volta com erro em vez de estourar", async () => {
    const r = await lancarGastoRapidoTextoLivre(42 as unknown as string);
    expect(r.error).toBe("Digite a descrição e o valor (ex.: Padaria 45,90).");
    expect(estado.inserts).toEqual([]);
  });
});
