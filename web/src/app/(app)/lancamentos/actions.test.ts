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
  retornoInsert: null as unknown, // o que o insert devolve (ids do .select("id"))
  retornoPorTabela: {} as Record<string, unknown>, // idem, por tabela (o fixo criado pelo "+")
  erroInsertPorTabela: {} as Record<string, Erro>,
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
                const erroInsert = operacao === "insert" ? (estado.erroInsertPorTabela[tabela] ?? null) : null;
                const retorno = tabela in estado.retornoPorTabela ? estado.retornoPorTabela[tabela] : estado.retornoInsert;
                return Promise.resolve({ data: operacao === "insert" && !erroInsert ? retorno : null, error: erroInsert }).then(ok, ko);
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
import { criarLancamento, criarLancamentoRapido, editarLancamento, excluirLancamento } from "./actions";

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
  estado.retornoInsert = null;
  estado.retornoPorTabela = {};
  estado.erroInsertPorTabela = {};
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

describe("criarLancamento e editarLancamento: projeto do mesmo escopo", () => {
  const CAT = "22222222-2222-4222-8222-222222222222";
  const FORMA = "33333333-3333-4333-8333-333333333333";
  const PROJ = "66666666-6666-4666-8666-666666666666";
  const form = (campos: Record<string, string> = {}) => {
    const f = new FormData();
    const base = {
      data: "2027-01-12",
      descricao: "Hotel",
      categoriaId: CAT,
      formaPagamentoId: FORMA,
      tipo: "Despesa",
      respType: "casal",
      splitPct: "50",
      valor: "300",
      statusPagamento: "Pago",
      projetoId: PROJ,
    };
    for (const [k, v] of Object.entries({ ...base, ...campos })) f.set(k, v);
    return f;
  };

  beforeEach(() => {
    estado.leituras = { categorias: { nivel1: "Despesa Variável" }, formas_pagamento: { id: FORMA, nome: "Pix" } };
  });

  it("criar: projeto de todos em gasto de todos grava; privado em gasto de todos, recusa", async () => {
    estado.leituras.projetos = { resp_type: "casal", resp_member_id: null };
    await criarLancamento({ error: null }, form());
    expect(estado.gravados[0]?.arg).toMatchObject({ projeto_id: PROJ, resp_type: "casal" });

    estado.gravados = [];
    estado.leituras.projetos = { resp_type: "member", resp_member_id: "m1" };
    expect((await criarLancamento({ error: null }, form())).error).toMatch(/outro escopo/);
    expect(estado.gravados).toEqual([]);
  });

  it("editar: trocar o escopo sem trocar o projeto, recusa; sem projeto, grava", async () => {
    estado.leituras.lancamentos = { categoria_id: CAT, tipo: "Despesa", status_pagamento: "Pago", data_pagamento: "2027-01-12", cartao_id: null };
    estado.leituras.projetos = { resp_type: "casal", resp_member_id: null };
    const r = await editarLancamento(ID, undefined, { error: null }, form({ respType: "member" }));
    expect(r.error).toMatch(/outro escopo/);
    expect(estado.gravados).toEqual([]);
    await editarLancamento(ID, undefined, { error: null }, form({ respType: "member", projetoId: "" }));
    expect(estado.gravados[0]?.arg).toMatchObject({ projeto_id: null });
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

describe("criarLancamentoRapido (modal do +)", () => {
  const CAT = "22222222-2222-4222-8222-222222222222";
  const FORMA = "33333333-3333-4333-8333-333333333333";
  const CARTAO = "44444444-4444-4444-8444-444444444444";
  const CONTA = "55555555-5555-4555-8555-555555555555";
  const form = (campos: Record<string, string> = {}) => {
    const f = new FormData();
    const base = { descricao: "Padaria", categoriaId: CAT, formaPagamentoId: FORMA, tipo: "Despesa", respType: "member", valor: "45.90", contaId: CONTA };
    for (const [k, v] of Object.entries({ ...base, ...campos })) f.set(k, v);
    return f;
  };
  const forma = (nome: string) => (estado.leituras.formas_pagamento = { id: FORMA, nome });
  const lancamentos = () => estado.gravados.filter((g) => g.tabela === "lancamentos");
  const gravado = () => lancamentos()[0]?.arg as Record<string, unknown>;

  beforeEach(() => {
    estado.leituras = { categorias: { nivel1: "Despesa Variável" }, contas: { id: CONTA } };
    forma("Pix");
    estado.retornoInsert = [{ id: "novo" }];
  });

  it("Pix: sai da conta escolhida, hoje, à vista e pago; sem redirecionar; devolve os ids para o Desfazer", async () => {
    redirecionados.length = 0;
    const r = await criarLancamentoRapido(form({ parcelas: "12", statusPagamento: "A Pagar", dataPagamento: "2020-01-01" }));
    expect(r).toEqual({ error: null, ids: ["novo"] });
    expect(redirecionados).toEqual([]);
    expect(estado.gravados).toHaveLength(1);
    expect(gravado()).toMatchObject({
      household_id: "h1",
      created_by: "u1",
      data: hojeSP(),
      data_pagamento: hojeSP(),
      status_pagamento: "Pago",
      valor: 45.9,
      conta_id: CONTA,
      resp_type: "member",
      resp_member_id: "m1",
    });
  });

  it("outro dia: o gasto e o pagamento ficam na data escolhida", async () => {
    await criarLancamentoRapido(form({ data: "2020-01-15" }));
    expect(gravado()).toMatchObject({ data: "2020-01-15", data_pagamento: "2020-01-15", status_pagamento: "Pago" });
  });

  it("outro dia no crédito: a fatura é a da data da compra, não a de hoje", async () => {
    forma("Crédito");
    estado.leituras.cartoes = { dia_fechamento: 25, dia_vencimento: 5 };
    await criarLancamentoRapido(form({ cartaoId: CARTAO, data: "2020-11-04" }));
    expect(gravado()).toMatchObject({ data: "2020-11-04", data_pagamento: "2020-12-05", status_pagamento: "A Pagar" });
  });

  it("boleto de outro dia agendado: a data escolhida, a pagar no vencimento", async () => {
    forma("Boleto");
    await criarLancamentoRapido(form({ data: "2020-01-15", agendar: "1", vencimento: "2027-01-15" }));
    expect(gravado()).toMatchObject({ data: "2020-01-15", data_pagamento: "2027-01-15", status_pagamento: "A Pagar" });
  });

  it("data futura, inválida ou apagada: erro, nada gravado (vazio não vira hoje)", async () => {
    for (const data of ["2099-01-01", "2020-02-30", "ontem", "", "  "]) {
      expect((await criarLancamentoRapido(form({ data }))).error).toBe("Informe uma data até hoje.");
    }
    expect(estado.gravados).toEqual([]);
  });

  it("“Onde foi?”: o local escolhido vai para fornecedor (sem espaços nas pontas); acima de 200 letras, recusa", async () => {
    await criarLancamentoRapido(form({ fornecedor: "  iFood " }));
    expect(gravado()).toMatchObject({ fornecedor: "iFood" });
    estado.gravados.length = 0;
    const r = await criarLancamentoRapido(form({ fornecedor: "x".repeat(201) }));
    expect(r.error).toBe("“Onde foi?” pode ter até 200 caracteres.");
    expect(estado.gravados).toEqual([]);
  });

  it("sem local: fornecedor nulo", async () => {
    await criarLancamentoRapido(form());
    expect(gravado()).toMatchObject({ fornecedor: null });
  });

  it("forma de outra família ou inexistente: erro, nada gravado", async () => {
    estado.leituras.formas_pagamento = null;
    expect((await criarLancamentoRapido(form())).error).toBe("Forma de pagamento inválida.");
    expect(estado.gravados).toEqual([]);
  });

  it("conta é obrigatória fora do crédito (gasto e receita): sem ela o saldo não bateria", async () => {
    expect((await criarLancamentoRapido(form({ contaId: "" }))).error).toBe("Escolha a conta de onde saiu.");
    estado.leituras.categorias = { nivel1: "Receita" };
    expect((await criarLancamentoRapido(form({ tipo: "Receita", contaId: "" }))).error).toBe("Escolha a conta onde entrou.");
    expect(estado.gravados).toEqual([]);
  });

  it("conta arquivada, de outra família ou id malformado: erro, nada gravado", async () => {
    expect((await criarLancamentoRapido(form({ contaId: "nao-e-uuid" }))).error).toBe("Conta inválida.");
    estado.leituras.contas = null;
    expect((await criarLancamentoRapido(form())).error).toBe("Conta inválida.");
    expect(estado.gravados).toEqual([]);
  });

  it("crédito: cartão obrigatório; entra na fatura, a pagar, sem conta", async () => {
    forma("Crédito");
    expect((await criarLancamentoRapido(form())).error).toBe("Escolha o cartão.");
    estado.leituras.cartoes = { dia_fechamento: 1, dia_vencimento: 10 };
    await criarLancamentoRapido(form({ cartaoId: CARTAO }));
    expect(gravado()).toMatchObject({ cartao_id: CARTAO, status_pagamento: "A Pagar" });
    expect(gravado()).not.toHaveProperty("conta_id");
  });

  it("crédito parcelado: N linhas que fecham o total, todas devolvidas para o Desfazer", async () => {
    forma("Crédito");
    estado.leituras.cartoes = { dia_fechamento: 1, dia_vencimento: 10 };
    estado.retornoInsert = [{ id: "p1" }, { id: "p2" }, { id: "p3" }];
    const r = await criarLancamentoRapido(form({ cartaoId: CARTAO, valor: "100", parcelas: "3" }));
    expect(r).toMatchObject({ error: null, ids: ["p1", "p2", "p3"] });
    const linhas = gravado() as unknown as Record<string, unknown>[];
    expect(linhas.map((l) => l.valor)).toEqual([33.33, 33.33, 33.34]);
    expect(linhas.every((l) => l.cartao_id === CARTAO)).toBe(true);
  });

  it("parcelas fora do crédito são ignoradas (Pix é à vista)", async () => {
    await criarLancamentoRapido(form({ parcelas: "6" }));
    expect(lancamentos()).toHaveLength(1);
    expect(Array.isArray(gravado())).toBe(false);
  });

  it("boleto agendado: a pagar no vencimento, saindo da conta escolhida; sem vencimento, erro", async () => {
    forma("Boleto");
    expect((await criarLancamentoRapido(form({ agendar: "1" }))).error).toBe("Informe o vencimento.");
    await criarLancamentoRapido(form({ agendar: "1", vencimento: "2027-01-15" }));
    expect(gravado()).toMatchObject({ data: hojeSP(), data_pagamento: "2027-01-15", status_pagamento: "A Pagar", conta_id: CONTA });
  });

  it("agendar só vale para boleto: Pix com agendar sai pago hoje", async () => {
    await criarLancamentoRapido(form({ agendar: "1", vencimento: "2027-01-15" }));
    expect(gravado()).toMatchObject({ status_pagamento: "Pago", data_pagamento: hojeSP() });
  });

  it("débito automático que repete: cria o fixo com a conta e lança o do mês ligado a ele", async () => {
    forma("Débito Automático");
    estado.retornoPorTabela.recorrentes = { id: "rec1" };
    const r = await criarLancamentoRapido(form({ descricao: "Luz", valor: "150", repetir: "1", dia: "5" }));
    expect(r).toMatchObject({ error: null, ids: ["novo"], recorrenteId: "rec1" });
    const fixoGravado = estado.gravados.find((g) => g.tabela === "recorrentes" && g.op === "insert")?.arg as Record<string, unknown>;
    // Nasce pausado e só liga depois do lançamento do mês: a geração automática não o lança em dobro no meio.
    expect(fixoGravado).toMatchObject({ ativo: false });
    const ordem = estado.gravados.map((g) => `${g.tabela}:${g.op}`);
    expect(ordem).toEqual(["recorrentes:insert", "lancamentos:insert", "recorrentes:update"]);
    expect(estado.gravados[2].arg).toEqual({ ativo: true });
    expect(fixoGravado).toMatchObject({
      household_id: "h1",
      descricao: "Luz",
      valor: 150,
      dia_vencimento: 5,
      conta_id: CONTA,
      resp_type: "member",
      resp_member_id: "m1",
    });
    const [ano, mes] = hojeSP().split("-");
    expect(gravado()).toMatchObject({ recorrente_id: "rec1", data: `${ano}-${mes}-05`, conta_id: CONTA });
    // Débito automático: vencido (ou hoje) já saiu da conta; antes do dia, fica a pagar.
    expect(gravado().status_pagamento).toBe(`${ano}-${mes}-05` <= hojeSP() ? "Pago" : "A Pagar");
  });

  it("repetir: dia inválido é recusado; repetir em forma que não é débito automático é ignorado", async () => {
    forma("Débito Automático");
    expect((await criarLancamentoRapido(form({ repetir: "1", dia: "32" }))).error).toBe("Dia do débito inválido.");
    forma("Pix");
    await criarLancamentoRapido(form({ repetir: "1", dia: "5" }));
    expect(estado.gravados.some((g) => g.tabela === "recorrentes")).toBe(false);
  });

  it("repetir antes da 0035 (coluna ausente): diz o que falta e não grava nada", async () => {
    forma("Débito Automático");
    estado.erroInsertPorTabela.recorrentes = { code: "PGRST204", message: "Could not find the 'conta_id' column of 'recorrentes'" };
    const r = await criarLancamentoRapido(form({ repetir: "1", dia: "5" }));
    expect(r.error).toMatch(/atualização do banco/);
    expect(lancamentos()).toEqual([]);
  });

  it("receita e quem está sozinho na família: sempre privado, mesmo que o pedido diga casal", async () => {
    estado.leituras.categorias = { nivel1: "Receita" };
    await criarLancamentoRapido(form({ tipo: "Receita", respType: "casal" }));
    expect(gravado()).toMatchObject({ resp_type: "member", resp_member_id: "m1", split_pct: null });

    estado.gravados = [];
    estado.leituras.categorias = { nivel1: "Despesa Variável" };
    estado.ctx = { ...ctx, members: [{ id: "m1" }] };
    await criarLancamentoRapido(form({ respType: "casal" }));
    expect(gravado()).toMatchObject({ resp_type: "member" });
  });

  it("gasto do casal: dividido, pago por quem lançou", async () => {
    await criarLancamentoRapido(form({ respType: "casal" }));
    expect(gravado()).toMatchObject({ resp_type: "casal", split_pct: 50, pago_por: "m1" });
  });

  it("\"Faz parte de…?\": liga ao projeto do mesmo escopo; de outro escopo, inexistente ou invisível, recusa", async () => {
    const PROJ = "66666666-6666-4666-8666-666666666666";
    estado.leituras.projetos = { resp_type: "member", resp_member_id: "m1" };
    await criarLancamentoRapido(form({ projetoId: PROJ }));
    expect(gravado()).toMatchObject({ projeto_id: PROJ, resp_type: "member" });

    estado.gravados.length = 0;
    // Projeto de todos num gasto "Só meu" (e o contrário): não grava.
    estado.leituras.projetos = { resp_type: "casal", resp_member_id: null };
    expect((await criarLancamentoRapido(form({ projetoId: PROJ }))).error).toBe(
      "Esse projeto é de outro escopo (“Só meu” × “De todos”). Escolha o mesmo do gasto.",
    );
    estado.leituras.projetos = { resp_type: "member", resp_member_id: "m1" };
    expect((await criarLancamentoRapido(form({ projetoId: PROJ, respType: "casal" }))).error).toMatch(/outro escopo/);
    // Projeto de outra família ou o privado do outro (a RLS esconde): não existe.
    estado.leituras.projetos = null;
    expect((await criarLancamentoRapido(form({ projetoId: PROJ }))).error).toBe("Projeto inválido.");
    expect((await criarLancamentoRapido(form({ projetoId: "nao-e-uuid" }))).error).toBe("Projeto inválido.");
    expect(lancamentos()).toEqual([]);
  });

  it("receita e fixo (\"repete todo mês\") não levam projeto", async () => {
    const PROJ = "66666666-6666-4666-8666-666666666666";
    estado.leituras.projetos = { resp_type: "member", resp_member_id: "m1" };
    estado.leituras.categorias = { nivel1: "Receita" };
    await criarLancamentoRapido(form({ tipo: "Receita", projetoId: PROJ }));
    expect(gravado()).not.toHaveProperty("projeto_id");
  });

  it("valor inválido ou categoria de outra família: erro, nada gravado", async () => {
    expect((await criarLancamentoRapido(form({ valor: "abc" }))).error).toBeTruthy();
    estado.leituras.categorias = null;
    expect((await criarLancamentoRapido(form())).error).toBe("Categoria inválida.");
    expect(estado.gravados).toEqual([]);
  });
});
