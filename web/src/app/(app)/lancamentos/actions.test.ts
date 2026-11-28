import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  lancamento: null as null | { recorrente_id: string | null; data: string },
  erroLeitura: null as null | Erro,
  erroPulo: null as null | Erro,
  arquivos: [] as { name: string }[],
  apagados: [{ id: "x" }] as { id: string }[],
  erroDelete: null as null | Erro,
  eventos: [] as string[],
  pulo: null as null | Record<string, unknown>,
  removidos: [] as string[],
  filtrosDelete: [] as [string, unknown][],
  leituras: {} as Record<string, unknown>, // select por tabela (criar/editar); sem entrada, `lancamento`
  gravados: [] as { tabela: string; op: string; arg: unknown }[], // insert/update fora de recorrentes_pulados
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const redirecionados = vi.hoisted(() => [] as string[]);
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    redirecionados.push(url);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    storage: {
      from: () => ({
        list: async () => ({ data: estado.arquivos, error: null }),
        remove: async (caminhos: string[]) => {
          estado.eventos.push("remover");
          estado.removidos.push(...caminhos);
          return { error: null };
        },
      }),
    },
    from: (tabela: string) => {
      let operacao: "select" | "insert" | "update" | "delete" = "select";
      let linha: unknown = {};
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              if (operacao === "insert" && tabela === "recorrentes_pulados") {
                estado.eventos.push("pulo");
                estado.pulo = linha as Record<string, unknown>;
                return Promise.resolve({ data: null, error: estado.erroPulo }).then(ok, ko);
              }
              if (operacao === "insert" || operacao === "update") {
                estado.gravados.push({ tabela, op: operacao, arg: linha });
                return Promise.resolve({ data: null, error: null }).then(ok, ko);
              }
              if (operacao === "delete") {
                estado.eventos.push("excluir");
                return Promise.resolve({ data: estado.apagados, error: estado.erroDelete }).then(ok, ko);
              }
              const dados = tabela in estado.leituras ? estado.leituras[tabela] : estado.lancamento;
              return Promise.resolve({ data: dados, error: estado.erroLeitura }).then(ok, ko);
            };
          }
          if (prop === "insert" || prop === "update") {
            return (l: unknown) => {
              operacao = prop;
              linha = l;
              return proxy;
            };
          }
          if (prop === "delete") {
            return () => {
              operacao = "delete";
              return proxy;
            };
          }
          if (prop === "eq") {
            return (col: string, valor: unknown) => {
              if (operacao === "delete" && tabela === "lancamentos") estado.filtrosDelete.push([col, valor]);
              return proxy;
            };
          }
          return () => proxy; // select, maybeSingle, returns…
        },
      });
      return proxy;
    },
  }),
}));

import { hojeSP } from "@/lib/periodo";
import { criarLancamento, editarLancamento, excluirLancamento } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";
const ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [{ id: "m1" }, { id: "m2" }] };
const ausente: Erro = { code: "PGRST205", message: "Could not find the table 'public.recorrentes_pulados'" };

beforeEach(() => {
  estado.ctx = ctx;
  estado.lancamento = { recorrente_id: "fx1", data: "2026-10-15" };
  estado.erroLeitura = null;
  estado.erroPulo = null;
  estado.arquivos = [];
  estado.apagados = [{ id: ID }];
  estado.erroDelete = null;
  estado.eventos = [];
  estado.pulo = null;
  estado.removidos = [];
  estado.filtrosDelete = [];
  estado.leituras = {};
  estado.gravados = [];
});

describe("excluirLancamento", () => {
  it("devolve o id do registro de exclusão da auditoria, para o Desfazer", async () => {
    estado.leituras.auditoria = { id: 42 };
    expect(await excluirLancamento(ID)).toEqual({ error: null, auditoriaId: 42 });
  });

  it("lançamento de fixo: lembra o pulo do mês ANTES de excluir (Extrato e Início se comportam igual)", async () => {
    expect(await excluirLancamento(ID)).toEqual({ error: null });
    expect(estado.eventos).toEqual(["pulo", "excluir"]);
    expect(estado.pulo).toEqual({
      recorrente_id: "fx1",
      household_id: "h1",
      competencia: "2026-10-01",
      created_by: "u1",
    });
  });

  it("lançamento comum: não grava pulo nenhum", async () => {
    estado.lancamento = { recorrente_id: null, data: "2026-10-15" };
    expect(await excluirLancamento(ID)).toEqual({ error: null });
    expect(estado.eventos).toEqual(["excluir"]);
  });

  it("já estava pulado (23505) ou o recurso ainda não existe (tabela ausente): segue e exclui", async () => {
    estado.erroPulo = { code: "23505", message: "duplicate key" };
    expect((await excluirLancamento(ID)).error).toBeNull();
    expect(estado.eventos).toEqual(["pulo", "excluir"]);

    estado.eventos = [];
    estado.erroPulo = ausente;
    expect((await excluirLancamento(ID)).error).toBeNull();
    expect(estado.eventos).toEqual(["pulo", "excluir"]);
  });

  it("falha ao lembrar o pulo por outro motivo: NÃO exclui (o fixo voltaria)", async () => {
    estado.erroPulo = { code: "42501", message: "permission denied" };
    const r = await excluirLancamento(ID);
    expect(r.error).toBeTruthy();
    expect(estado.eventos).toEqual(["pulo"]);
  });

  it("os arquivos do comprovante saem antes da linha, com o caminho em minúsculas", async () => {
    estado.arquivos = [{ name: "a.jpg" }];
    await excluirLancamento(ID.toUpperCase());
    expect(estado.eventos).toEqual(["pulo", "remover", "excluir"]);
    expect(estado.removidos).toEqual([`h1/${ID}/a.jpg`]);
  });

  it("lançamento que não existe ou não é visível: não encontrado, nada é apagado", async () => {
    estado.lancamento = null;
    const r = await excluirLancamento(ID);
    expect(r.error).toMatch(/não encontrado/i);
    expect(estado.eventos).toEqual([]);
  });

  it("soAPagar: o delete é condicional e avisa se o status mudou no meio do caminho", async () => {
    expect((await excluirLancamento(ID, { soAPagar: true })).error).toBeNull();
    expect(estado.filtrosDelete).toContainEqual(["status_pagamento", "A Pagar"]);

    estado.apagados = []; // alguém marcou como pago: nenhuma linha casou
    const r = await excluirLancamento(ID, { soAPagar: true });
    expect(r.error).toMatch(/mudou/i);
  });

  it("sem sessão ou id inválido", async () => {
    estado.ctx = null;
    expect((await excluirLancamento(ID)).error).toBe("Sua sessão expirou. Entre de novo.");
    estado.ctx = ctx;
    expect((await excluirLancamento("nao-e-uuid")).error).toBe("Lançamento inválido.");
  });
});

describe("criarLancamento e editarLancamento: quem pagou", () => {
  const CAT = "22222222-2222-4222-8222-222222222222";
  const FORMA = "33333333-3333-4333-8333-333333333333";
  const form = (campos: Record<string, string> = {}) => {
    const f = new FormData();
    const base = {
      data: "2026-11-04",
      descricao: "Mercado",
      categoriaId: CAT,
      formaPagamentoId: FORMA,
      tipo: "Despesa",
      respType: "casal",
      splitPct: "50",
      valor: "100",
      statusPagamento: "Pago",
    };
    for (const [k, v] of Object.entries({ ...base, ...campos })) f.set(k, v);
    return f;
  };
  const gravado = () => estado.gravados[0]?.arg as Record<string, unknown>;

  beforeEach(() => {
    estado.leituras = {
      categorias: { nivel1: "Despesa Variável" },
      formas_pagamento: { id: FORMA },
      lancamentos: { categoria_id: CAT, tipo: "Despesa" },
    };
  });

  it("criar sem o campo: quem lança é quem pagou; família e autor do contexto", async () => {
    await criarLancamento({ error: null }, form({ household_id: "outra", created_by: "outro" }));
    expect(estado.gravados).toHaveLength(1);
    expect(estado.gravados[0]).toMatchObject({ tabela: "lancamentos", op: "insert" });
    expect(gravado()).toMatchObject({ household_id: "h1", created_by: "u1", pago_por: "m1" });
  });

  it("criar com o outro membro ou com \"não informado\"", async () => {
    await criarLancamento({ error: null }, form({ pago_por: "m2" }));
    expect(gravado()).toMatchObject({ pago_por: "m2" });

    estado.gravados = [];
    await criarLancamento({ error: null }, form({ pago_por: "" }));
    expect(gravado()).toMatchObject({ pago_por: null });
  });

  it("criar individual ou receita: sem pagador, mesmo que o formulário mande um", async () => {
    await criarLancamento({ error: null }, form({ respType: "member", pago_por: "m2" }));
    expect(gravado()).toMatchObject({ resp_type: "member", pago_por: null });

    estado.gravados = [];
    estado.leituras.categorias = { nivel1: "Receita" };
    await criarLancamento({ error: null }, form({ tipo: "Receita", pago_por: "m2" }));
    expect(gravado()).toMatchObject({ tipo: "Receita", pago_por: null });
  });

  it("parcelas criadas juntas herdam o mesmo pagador", async () => {
    await criarLancamento({ error: null }, form({ parcelas: "3", pago_por: "m2" }));
    const linhas = estado.gravados[0].arg as Record<string, unknown>[];
    expect(linhas).toHaveLength(3);
    expect(linhas.map((l) => l.pago_por)).toEqual(["m2", "m2", "m2"]);
  });

  it("pagador de fora da família: falha sem gravar", async () => {
    const r = await criarLancamento({ error: null }, form({ pago_por: "m9" }));
    expect(r.error).toBe("Quem pagou não é da família.");
    expect(estado.gravados).toEqual([]);
  });

  it("compra de cartão a pagar não vira Pago pela edição: se paga pela fatura", async () => {
    estado.leituras.lancamentos = { categoria_id: CAT, tipo: "Despesa", status_pagamento: "A Pagar", data_pagamento: "2026-12-10", cartao_id: "c1" };
    const r = await editarLancamento(ID, undefined, { error: null }, form({ statusPagamento: "Pago" }));
    expect(r.error).toMatch(/fatura/);
    expect(estado.gravados).toEqual([]);
  });

  it("editar sem o campo não mexe no pagador gravado", async () => {
    await editarLancamento(ID, undefined, { error: null }, form());
    expect(estado.gravados[0]).toMatchObject({ tabela: "lancamentos", op: "update" });
    expect(gravado()).not.toHaveProperty("pago_por");
  });

  it("editar trocando o pagador, ou tirando", async () => {
    await editarLancamento(ID, undefined, { error: null }, form({ pago_por: "m2" }));
    expect(gravado()).toMatchObject({ pago_por: "m2" });

    estado.gravados = [];
    await editarLancamento(ID, undefined, { error: null }, form({ pago_por: "" }));
    expect(gravado()).toMatchObject({ pago_por: null });
  });

  it("editar para individual tira o pagador, mesmo sem o campo (o banco exige)", async () => {
    await editarLancamento(ID, undefined, { error: null }, form({ respType: "member" }));
    expect(gravado()).toMatchObject({ resp_type: "member", pago_por: null });
  });

  const MES_ANO = new RegExp("^/lancamentos[?]mes=[0-9]{1,2}&ano=[0-9]{4}$");

  it("editar volta para onde foi aberto (Divisão, Início, projeto) e ignora destino fora da lista", async () => {
    redirecionados.length = 0;
    await editarLancamento(ID, "/lancamentos/divisao?mes=11&ano=2026", { error: null }, form());
    await editarLancamento(ID, "https://evil.com", { error: null }, form());
    await editarLancamento(ID, "//evil.com", { error: null }, form());
    await editarLancamento(ID, undefined, { error: null }, form());
    expect(redirecionados).toEqual([
      "/lancamentos/divisao?mes=11&ano=2026",
      expect.stringMatching(MES_ANO),
      expect.stringMatching(MES_ANO),
      expect.stringMatching(MES_ANO),
    ]);
  });

  it("editar com pagador de fora da família: falha sem gravar", async () => {
    const r = await editarLancamento(ID, undefined, { error: null }, form({ pago_por: "m9" }));
    expect(r.error).toBe("Quem pagou não é da família.");
    expect(estado.gravados).toEqual([]);
  });

  it("editar recusa id ou projetoId inválido e zera conta_id ao vincular cartão", async () => {
    const rId = await editarLancamento("nao-e-uuid", undefined, { error: null }, form());
    expect(rId.error).toBe("Lançamento inválido.");
    expect(estado.gravados).toEqual([]);

    const rProj = await editarLancamento(ID, undefined, { error: null }, form({ projetoId: "nao-e-uuid" }));
    expect(rProj.error).toBe("Projeto inválido.");
    expect(estado.gravados).toEqual([]);
    // Criar também confere (antes ia ao banco e o erro de sintaxe virava mensagem genérica).
    expect((await criarLancamento({ error: null }, form({ projetoId: "nao-e-uuid" }))).error).toBe("Projeto inválido.");
    expect(estado.gravados).toEqual([]);

    const CARTAO = "44444444-4444-4444-8444-444444444444";
    const CONTA = "55555555-5555-4555-8555-555555555555";
    estado.leituras = {
      ...estado.leituras,
      cartoes: { dia_fechamento: 25, dia_vencimento: 5 },
      formas_pagamento: { id: FORMA, nome: "Pix" },
    };
    const rForma = await editarLancamento(ID, undefined, { error: null }, form({ cartaoId: CARTAO, contaId: CONTA }));
    expect(rForma.error).toBe("Cartão só com a forma de pagamento Crédito.");
    expect(estado.gravados).toEqual([]);

    estado.leituras = {
      ...estado.leituras,
      formas_pagamento: { id: FORMA, nome: "Cartão de Crédito" },
    };
    await editarLancamento(ID, undefined, { error: null }, form({ cartaoId: CARTAO, contaId: CONTA, statusPagamento: "A Pagar" }));
    expect(gravado()).toMatchObject({ cartao_id: CARTAO, conta_id: null });
  });

  it("editar compra de cartão JÁ PAGA pela fatura, no mesmo cartão, não zera a conta que pagou (o saldo não volta)", async () => {
    const CARTAO = "44444444-4444-4444-8444-444444444444";
    estado.leituras = {
      ...estado.leituras,
      cartoes: { dia_fechamento: 25, dia_vencimento: 5 },
      formas_pagamento: { id: FORMA, nome: "Cartão de Crédito" },
      lancamentos: { categoria_id: CAT, tipo: "Despesa", status_pagamento: "Pago", data_pagamento: "2026-11-05", cartao_id: CARTAO },
    };
    // O formulário manda o cartão (e esconde a conta) ao editar qualquer compra do cartão.
    await editarLancamento(ID, undefined, { error: null }, form({ cartaoId: CARTAO, statusPagamento: "Pago" }));
    expect(gravado()).toMatchObject({ cartao_id: CARTAO });
    expect(gravado()).not.toHaveProperty("conta_id");
  });

  it("compra já paga não troca de cartão nem vai para o cartão: o dinheiro sumiria do saldo e da fatura", async () => {
    const CARTAO = "44444444-4444-4444-8444-444444444444";
    const OUTRO = "66666666-6666-4666-8666-666666666666";
    estado.leituras = {
      ...estado.leituras,
      cartoes: { dia_fechamento: 25, dia_vencimento: 5 },
      formas_pagamento: { id: FORMA, nome: "Cartão de Crédito" },
      lancamentos: { categoria_id: CAT, tipo: "Despesa", status_pagamento: "Pago", data_pagamento: "2026-11-05", cartao_id: CARTAO },
    };
    const troca = await editarLancamento(ID, undefined, { error: null }, form({ cartaoId: OUTRO, statusPagamento: "Pago" }));
    expect(troca.error).toMatch(/marque "A pagar"/);
    expect(estado.gravados).toEqual([]);

    // Pago, fora do cartão (saiu de uma conta): também não vai para o cartão.
    estado.leituras = { ...estado.leituras, lancamentos: { categoria_id: CAT, tipo: "Despesa", status_pagamento: "Pago", data_pagamento: "2026-11-05", cartao_id: null } };
    const paraCartao = await editarLancamento(ID, undefined, { error: null }, form({ cartaoId: CARTAO, statusPagamento: "Pago" }));
    expect(paraCartao.error).toMatch(/marque "A pagar"/);
    expect(estado.gravados).toEqual([]);

    // Reaberta como "A Pagar": entra na fatura do cartão novo e perde a conta (que volta ao saldo).
    estado.gravados = [];
    await editarLancamento(ID, undefined, { error: null }, form({ cartaoId: CARTAO, statusPagamento: "A Pagar" }));
    expect(gravado()).toMatchObject({ cartao_id: CARTAO, status_pagamento: "A Pagar", conta_id: null });
  });

  it("A Pagar → \"Já paguei\" sem trocar a data: grava hoje, não o vencimento antigo (LOG-10)", async () => {
    estado.leituras.lancamentos = { categoria_id: CAT, tipo: "Despesa", status_pagamento: "A Pagar", data_pagamento: "2027-01-10" };
    await editarLancamento(ID, undefined, { error: null }, form({ statusPagamento: "Pago", dataPagamento: "2027-01-10" }));
    expect(gravado()).toMatchObject({ status_pagamento: "Pago", data_pagamento: hojeSP() });

    // A pessoa escolheu outra data: vale a dela.
    estado.gravados = [];
    await editarLancamento(ID, undefined, { error: null }, form({ statusPagamento: "Pago", dataPagamento: "2026-11-02" }));
    expect(gravado()).toMatchObject({ data_pagamento: "2026-11-02" });

    // Já estava pago: nada muda na data.
    estado.gravados = [];
    estado.leituras.lancamentos = { categoria_id: CAT, tipo: "Despesa", status_pagamento: "Pago", data_pagamento: "2026-10-01" };
    await editarLancamento(ID, undefined, { error: null }, form({ statusPagamento: "Pago", dataPagamento: "2026-10-01" }));
    expect(gravado()).toMatchObject({ data_pagamento: "2026-10-01" });
  });

  it("passar para o cartão ou trocar de cartão recalcula o vencimento pela fatura (LOG-15)", async () => {
    const CARTAO = "44444444-4444-4444-8444-444444444444";
    const OUTRO = "66666666-6666-4666-8666-666666666666";
    estado.leituras = {
      ...estado.leituras,
      cartoes: { dia_fechamento: 25, dia_vencimento: 5 },
      formas_pagamento: { id: FORMA, nome: "Crédito" },
      lancamentos: { categoria_id: CAT, tipo: "Despesa", status_pagamento: "Pago", data_pagamento: "2026-11-04", cartao_id: null },
    };
    // Compra em 04/11 num cartão que fecha dia 25 e vence dia 5: fatura de 05/12.
    await editarLancamento(ID, undefined, { error: null }, form({ cartaoId: CARTAO, statusPagamento: "A Pagar" }));
    expect(gravado()).toMatchObject({ cartao_id: CARTAO, status_pagamento: "A Pagar", conta_id: null, data_pagamento: "2026-12-05" });

    estado.gravados = [];
    estado.leituras.lancamentos = { categoria_id: CAT, tipo: "Despesa", status_pagamento: "A Pagar", data_pagamento: "2026-12-05", cartao_id: OUTRO };
    estado.leituras.cartoes = { dia_fechamento: 10, dia_vencimento: 17 };
    await editarLancamento(ID, undefined, { error: null }, form({ cartaoId: CARTAO, statusPagamento: "A Pagar" }));
    expect(gravado()).toMatchObject({ data_pagamento: "2026-11-17" });

    // Mesmo cartão: o vencimento que veio do formulário fica.
    estado.gravados = [];
    estado.leituras.lancamentos = { categoria_id: CAT, tipo: "Despesa", status_pagamento: "A Pagar", data_pagamento: "2026-12-05", cartao_id: CARTAO };
    await editarLancamento(ID, undefined, { error: null }, form({ cartaoId: CARTAO, statusPagamento: "A Pagar", dataPagamento: "2026-12-05" }));
    expect(gravado()).toMatchObject({ data_pagamento: "2026-12-05" });
  });
});
