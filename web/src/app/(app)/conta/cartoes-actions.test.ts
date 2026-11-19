import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { criarSupabaseFalso } from "@/test/supabase-falso";

const estado = vi.hoisted(() => ({ ctx: null as null | Record<string, unknown> }));
const banco = criarSupabaseFalso();

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => banco.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { criarCartao, editarCartao, excluirCartao, pagarFatura } from "./cartoes-actions";

const CARTAO = "11111111-1111-4111-8111-111111111111";
const CONTA = "22222222-2222-4222-8222-222222222222";
const VENCIMENTO = "2026-12-10";

const formulario = (campos: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.set(k, v);
  return fd;
};
const cartao = { nome: "Nubank", fechamento: "3", vencimento: "10", limite: "1.250,90" };
const duplicado = { code: "23505", message: "duplicate key value violates unique constraint cartoes_nome" };

beforeEach(() => {
  estado.ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
  banco.limpar();
  // Editar e excluir conferem que a linha existia (.select("id")): por padrão o banco acha o cartão.
  banco.responder("cartoes", "update", { data: [{ id: CARTAO }] });
  banco.responder("cartoes", "delete", { data: [{ id: CARTAO }] });
});

// Criar e editar leem o formulário com a mesma regra: os dois têm que recusar igual.
const salvar = {
  criarCartao: (fd: FormData) => criarCartao(fd),
  editarCartao: (fd: FormData) => editarCartao(CARTAO, fd),
};

describe.each(Object.entries(salvar))("%s", (_, acao) => {
  it("sem sessão não grava", async () => {
    estado.ctx = null;
    expect((await acao(formulario(cartao))).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });

  it("fechamento no mesmo dia do vencimento é recusado", async () => {
    const r = await acao(formulario({ ...cartao, fechamento: "10", vencimento: "10" }));
    expect(r.error).toMatch(/diferentes/);
    expect(banco.chamadas).toEqual([]);
  });

  it("dias fora de 1 a 31 ou vazios são recusados", async () => {
    for (const dia of ["0", "32", "", "abc", "2.5"]) {
      expect((await acao(formulario({ ...cartao, fechamento: dia }))).error, `fechamento ${dia}`).toMatch(/fechamento/);
      expect((await acao(formulario({ ...cartao, vencimento: dia }))).error, `vencimento ${dia}`).toMatch(/vencimento/);
    }
    expect(banco.chamadas).toEqual([]);
  });

  it("limite zero, negativo ou que não é número é recusado", async () => {
    for (const limite of ["0", "-45,90", "abc"]) {
      expect((await acao(formulario({ ...cartao, limite }))).error, limite).toMatch(/limite/i);
    }
    expect(banco.chamadas).toEqual([]);
  });

  it("limite em branco vira não informado (null); preenchido vai em reais", async () => {
    expect(await acao(formulario({ ...cartao, limite: "" }))).toEqual({ error: null });
    expect(await acao(formulario({ ...cartao, limite: "45,90" }))).toEqual({ error: null });
    const [semLimite, comLimite] = banco.chamadas;
    expect(semLimite.payload).toMatchObject({ nome: "Nubank", dia_fechamento: 3, dia_vencimento: 10, limite: null });
    expect(comLimite.payload).toMatchObject({ limite: 45.9 });
  });

  it("nome repetido (23505) vira \"já existe\"", async () => {
    banco.responder("cartoes", "insert", { error: duplicado });
    banco.responder("cartoes", "update", { error: duplicado });
    expect((await acao(formulario(cartao))).error).toMatch(/já existe/i);
  });

  it("outro erro do banco não mostra o detalhe interno", async () => {
    const interno = { code: "42501", message: "new row violates row-level security policy for table cartoes" };
    banco.responder("cartoes", "insert", { error: interno });
    banco.responder("cartoes", "update", { error: interno });
    const r = await acao(formulario(cartao));
    expect(r.error).toBeTruthy();
    expect(r.error).not.toMatch(/row-level/);
  });
});

describe("criarCartao", () => {
  it("cartão pessoal é de quem cadastra, mesmo que o formulário mande outro membro", async () => {
    const fd = formulario({ ...cartao, resp_member_id: "m2", household_id: "outra" });
    expect(await criarCartao(fd)).toEqual({ error: null });
    expect(banco.chamadasDe("cartoes", "insert")[0].payload).toEqual({
      household_id: "h1",
      nome: "Nubank",
      dia_fechamento: 3,
      dia_vencimento: 10,
      limite: 1250.9,
      resp_type: "member",
      resp_member_id: "m1",
      created_by: "u1",
    });
  });

  it("cartão do casal não tem dono", async () => {
    await criarCartao(formulario({ ...cartao, escopo: "casal" }));
    expect(banco.chamadasDe("cartoes", "insert")[0].payload).toMatchObject({ resp_type: "casal", resp_member_id: null });
  });
});

describe("editarCartao", () => {
  it("edita filtrando por id e família, sem trocar o dono", async () => {
    expect(await editarCartao(CARTAO, formulario({ ...cartao, escopo: "casal" }))).toEqual({ error: null });
    const [update] = banco.chamadasDe("cartoes", "update");
    expect(update.payload).toEqual({ nome: "Nubank", dia_fechamento: 3, dia_vencimento: 10, limite: 1250.9 });
    expect(update.filtros).toEqual([
      ["eq", "id", CARTAO],
      ["eq", "household_id", "h1"],
    ]);
  });

  it("id inválido não vai ao banco", async () => {
    expect((await editarCartao("abc", formulario(cartao))).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });
});

describe("excluirCartao", () => {
  it("cartão com compras (23503) pede para arquivar", async () => {
    banco.responder("cartoes", "delete", { error: { code: "23503", message: "violates foreign key constraint" } });
    const r = await excluirCartao(CARTAO);
    expect(r.error).toMatch(/Arquive/);
    expect(banco.chamadasDe("cartoes", "delete")[0].filtros).toContainEqual(["eq", "household_id", "h1"]);
  });

  it("cartão sem compras é excluído", async () => {
    expect(await excluirCartao(CARTAO)).toEqual({ error: null });
  });
});

describe("pagarFatura", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-19T15:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const faturas = () => banco.chamadasDe("pagar_fatura", "rpc");

  it("sem conta escolhida só marca como paga: RPC com p_conta null", async () => {
    expect(await pagarFatura(CARTAO, VENCIMENTO, formulario({ contaId: "" }))).toEqual({ error: null });
    expect(await pagarFatura(CARTAO, VENCIMENTO, formulario({}))).toEqual({ error: null });
    expect(faturas().map((c) => c.payload)).toEqual([
      { p_cartao: CARTAO, p_vencimento: VENCIMENTO, p_conta: null },
      { p_cartao: CARTAO, p_vencimento: VENCIMENTO, p_conta: null },
    ]);
  });

  it("com conta escolhida, debita dela", async () => {
    expect(await pagarFatura(CARTAO, VENCIMENTO, formulario({ contaId: CONTA }))).toEqual({ error: null });
    expect(faturas()[0].payload).toEqual({ p_cartao: CARTAO, p_vencimento: VENCIMENTO, p_conta: CONTA });
  });

  it("conta ou cartão que não são uuid não chamam a RPC", async () => {
    expect((await pagarFatura(CARTAO, VENCIMENTO, formulario({ contaId: "abc" }))).error).toBeTruthy();
    expect((await pagarFatura("abc", VENCIMENTO, formulario({ contaId: CONTA }))).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });

  it("sem sessão não chama a RPC", async () => {
    estado.ctx = null;
    expect((await pagarFatura(CARTAO, VENCIMENTO, formulario({ contaId: CONTA }))).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });

  it("a mensagem da função do banco (P0001) chega como veio; outro erro, não", async () => {
    banco.responder("pagar_fatura", "rpc", { error: { code: "P0001", message: "Essa fatura já foi paga." } });
    expect((await pagarFatura(CARTAO, VENCIMENTO, formulario({ contaId: CONTA }))).error).toBe("Essa fatura já foi paga.");

    banco.responder("pagar_fatura", "rpc", { error: { code: "XX000", message: "detalhe interno" } });
    const r = await pagarFatura(CARTAO, VENCIMENTO, formulario({ contaId: CONTA }));
    expect(r.error).toBeTruthy();
    expect(r.error).not.toMatch(/detalhe interno/);
  });
});
