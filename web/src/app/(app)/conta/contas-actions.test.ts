import { beforeEach, describe, expect, it, vi } from "vitest";
import { criarSupabaseFalso } from "@/test/supabase-falso";

const estado = vi.hoisted(() => ({ ctx: null as null | Record<string, unknown> }));
const banco = criarSupabaseFalso();

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => banco.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { editarConta } from "./contas-actions";

const CONTA = "11111111-1111-4111-8111-111111111111";

const formulario = (campos: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.set(k, v);
  return fd;
};
// O que a tela manda ao abrir uma conta com R$ 1.250,90: o saldo do input numérico e o mesmo valor escondido.
const aberta = { nome: "Nubank", saldo: "1250.90", saldoOriginal: "1250.90" };
const ajustes = () => banco.chamadasDe("ajustar_saldo_conta", "rpc");

beforeEach(() => {
  estado.ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
  banco.limpar();
});

describe("editarConta", () => {
  it("sem sessão não mexe em nada", async () => {
    estado.ctx = null;
    expect((await editarConta(CONTA, formulario(aberta))).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });

  it("só o nome mudou: renomeia na família do contexto e não acerta o saldo", async () => {
    expect(await editarConta(CONTA, formulario({ ...aberta, nome: "Nubank da casa" }))).toEqual({ error: null });
    const [update] = banco.chamadasDe("contas", "update");
    expect(update.payload).toEqual({ nome: "Nubank da casa" });
    expect(update.filtros).toEqual([
      ["eq", "id", CONTA],
      ["eq", "household_id", "h1"],
    ]);
    expect(ajustes()).toEqual([]);
  });

  it("saldo vazio ou ausente não zera a conta", async () => {
    expect(await editarConta(CONTA, formulario({ ...aberta, saldo: "" }))).toEqual({ error: null });
    expect(await editarConta(CONTA, formulario({ nome: "Nubank" }))).toEqual({ error: null });
    expect(ajustes()).toEqual([]);
    for (const update of banco.chamadasDe("contas", "update")) expect(update.payload).toEqual({ nome: "Nubank" });
  });

  it("saldo igual ao que a tela mostrava, mesmo escrito de outro jeito, não chama o acerto", async () => {
    expect(await editarConta(CONTA, formulario({ ...aberta, saldo: "1.250,90" }))).toEqual({ error: null });
    expect(ajustes()).toEqual([]);
  });

  it("saldo novo chama o acerto do banco com o valor em reais", async () => {
    expect(await editarConta(CONTA, formulario({ ...aberta, saldo: "1.250,90", saldoOriginal: "1000.00" }))).toEqual({
      error: null,
    });
    expect(ajustes()).toHaveLength(1);
    expect(ajustes()[0].payload).toEqual({ p_conta: CONTA, p_saldo: 1250.9 });
  });

  it("saldo negativo (cheque especial) também é acertado", async () => {
    expect(await editarConta(CONTA, formulario({ ...aberta, saldo: "-45,90" }))).toEqual({ error: null });
    expect(ajustes()[0].payload).toEqual({ p_conta: CONTA, p_saldo: -45.9 });
  });

  it("saldo que não é número é recusado antes de ir ao banco", async () => {
    expect((await editarConta(CONTA, formulario({ ...aberta, saldo: "abc" }))).error).toMatch(/saldo/i);
    expect(banco.chamadas).toEqual([]);
  });

  it("id ou nome inválidos são recusados antes de ir ao banco", async () => {
    expect((await editarConta("abc", formulario(aberta))).error).toBeTruthy();
    expect((await editarConta(CONTA, formulario({ ...aberta, nome: "   " }))).error).toMatch(/nome/i);
    expect((await editarConta(CONTA, formulario({ ...aberta, nome: "a".repeat(61) }))).error).toMatch(/nome/i);
    expect(banco.chamadas).toEqual([]);
  });

  it("cheque especial é ignorado fora da conta corrente", async () => {
    banco.responder("contas", "select", { data: { tipo: "poupanca" } });
    const r = await editarConta(CONTA, formulario({ ...aberta, limiteCheque: "1.250,90", diasSemJuros: "10" }));
    expect(r).toEqual({ error: null });
    expect(banco.chamadasDe("contas", "select")[0].filtros).toContainEqual(["eq", "household_id", "h1"]);
    expect(banco.chamadasDe("contas", "update")[0].payload).toEqual({ nome: "Nubank" });
  });

  it("na conta corrente grava limite e dias sem juros; em branco vira não informado", async () => {
    banco.responder("contas", "select", { data: { tipo: "corrente" } });
    await editarConta(CONTA, formulario({ ...aberta, limiteCheque: "1.250,90", diasSemJuros: "10" }));
    await editarConta(CONTA, formulario({ ...aberta, limiteCheque: "", diasSemJuros: "" }));
    const [comLimite, emBranco] = banco.chamadasDe("contas", "update");
    expect(comLimite.payload).toEqual({ nome: "Nubank", limite_cheque_especial: 1250.9, dias_sem_juros: 10 });
    expect(emBranco.payload).toEqual({ nome: "Nubank", limite_cheque_especial: null, dias_sem_juros: null });
  });

  it("dias sem juros fora de 0 a 31 são recusados; 0 e 31 passam", async () => {
    for (const dias of ["32", "-1", "1.5", "abc"]) {
      const r = await editarConta(CONTA, formulario({ ...aberta, limiteCheque: "", diasSemJuros: dias }));
      expect(r.error, dias).toMatch(/Dias sem juros/);
    }
    expect(banco.chamadas).toEqual([]);

    banco.responder("contas", "select", { data: { tipo: "corrente" } });
    for (const dias of ["0", "31"]) {
      expect(await editarConta(CONTA, formulario({ ...aberta, limiteCheque: "", diasSemJuros: dias })), dias).toEqual({
        error: null,
      });
    }
  });

  it("limite de cheque especial zero, negativo ou que não é número é recusado", async () => {
    for (const limite of ["0", "-45,90", "abc"]) {
      const r = await editarConta(CONTA, formulario({ ...aberta, limiteCheque: limite, diasSemJuros: "" }));
      expect(r.error, limite).toMatch(/limite/i);
    }
    expect(banco.chamadas).toEqual([]);
  });

  it("nome repetido na família vira mensagem e não acerta o saldo", async () => {
    banco.responder("contas", "update", { error: { code: "23505", message: "duplicate key value violates unique constraint" } });
    const r = await editarConta(CONTA, formulario({ ...aberta, saldoOriginal: "1000.00" }));
    expect(r.error).toMatch(/Já existe/);
    expect(ajustes()).toEqual([]);
  });

  it("falha no acerto do saldo avisa que o nome foi salvo; a mensagem da função do banco chega como veio", async () => {
    banco.responder("ajustar_saldo_conta", "rpc", { error: { code: "XX000", message: "detalhe interno" } });
    const generico = await editarConta(CONTA, formulario({ ...aberta, saldoOriginal: "1000.00" }));
    expect(generico.error).toMatch(/nome foi salvo/);
    expect(generico.error).not.toMatch(/detalhe interno/);

    banco.responder("ajustar_saldo_conta", "rpc", { error: { code: "P0001", message: "Conta arquivada." } });
    expect((await editarConta(CONTA, formulario({ ...aberta, saldoOriginal: "1000.00" }))).error).toBe("Conta arquivada.");
  });
});
