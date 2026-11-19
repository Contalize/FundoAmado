import { beforeEach, describe, expect, it, vi } from "vitest";
import { criarSupabaseFalso } from "@/test/supabase-falso";

const estado = vi.hoisted(() => ({ ctx: null as null | Record<string, unknown> }));
const banco = criarSupabaseFalso();

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => banco.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

import { criarTransferencia, excluirTransferencia } from "./transferencia-actions";

const ORIGEM = "11111111-1111-4111-8111-111111111111";
const DESTINO = "22222222-2222-4222-8222-222222222222";
const TRANSFERENCIA = "33333333-3333-4333-8333-333333333333";

const formulario = (campos: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.set(k, v);
  return fd;
};
const valida = { origem: ORIGEM, destino: DESTINO, valor: "1.250,90", data: "2026-11-05", descricao: "" };
const duasContasAtivas = () =>
  banco.responder("contas", "select", {
    data: [
      { id: ORIGEM, arquivada: false },
      { id: DESTINO, arquivada: false },
    ],
  });

beforeEach(() => {
  estado.ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
  banco.limpar();
  duasContasAtivas();
});

describe("criarTransferencia", () => {
  it("sem sessão não grava nada", async () => {
    estado.ctx = null;
    expect((await criarTransferencia(formulario(valida))).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });

  it("origem igual ao destino é recusada antes de ir ao banco", async () => {
    const r = await criarTransferencia(formulario({ ...valida, destino: ORIGEM }));
    expect(r.error).toMatch(/diferentes/);
    expect(banco.chamadas).toEqual([]);
  });

  it("valor zero, negativo ou que não é número é recusado", async () => {
    for (const valor of ["0", "-10", "-45,90", "abc", ""]) {
      const r = await criarTransferencia(formulario({ ...valida, valor }));
      expect(r.error, valor).toMatch(/valor/i);
    }
    expect(banco.chamadas).toEqual([]);
  });

  it("data vazia, fora de 2000–2100 ou com ano de 5 dígitos é recusada", async () => {
    for (const data of ["", "1999-12-31", "2101-01-01", "20260-11-05", "05/11/2026"]) {
      const r = await criarTransferencia(formulario({ ...valida, data }));
      expect(r.error, data).toMatch(/data/i);
    }
    expect(banco.chamadas).toEqual([]);
  });

  it("descrição com mais de 120 letras é recusada; com 120 passa", async () => {
    const longa = await criarTransferencia(formulario({ ...valida, descricao: "a".repeat(121) }));
    expect(longa.error).toMatch(/120/);
    expect(banco.chamadas).toEqual([]);

    await expect(criarTransferencia(formulario({ ...valida, descricao: "a".repeat(120) }))).rejects.toThrow(/REDIRECT/);
    expect(banco.chamadasDe("transferencias", "insert")).toHaveLength(1);
  });

  it("id de conta que não é uuid é recusado sem consultar", async () => {
    const r = await criarTransferencia(formulario({ ...valida, origem: "1 or 1=1" }));
    expect(r.error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });

  it("confere as duas contas na família de quem transfere", async () => {
    await expect(criarTransferencia(formulario(valida))).rejects.toThrow(/REDIRECT/);
    const [leitura] = banco.chamadasDe("contas", "select");
    expect(leitura.filtros).toContainEqual(["in", "id", [ORIGEM, DESTINO]]);
    expect(leitura.filtros).toContainEqual(["eq", "household_id", "h1"]);
  });

  it("conta de outra família (o banco só devolve uma das duas) é recusada", async () => {
    banco.responder("contas", "select", { data: [{ id: ORIGEM, arquivada: false }] });
    const r = await criarTransferencia(formulario(valida));
    expect(r.error).toMatch(/inválida/);
    expect(banco.chamadasDe("transferencias")).toEqual([]);
  });

  it("conta arquivada é recusada", async () => {
    banco.responder("contas", "select", {
      data: [
        { id: ORIGEM, arquivada: false },
        { id: DESTINO, arquivada: true },
      ],
    });
    const r = await criarTransferencia(formulario(valida));
    expect(r.error).toMatch(/arquivada/);
    expect(banco.chamadasDe("transferencias")).toEqual([]);
  });

  it("grava com família e autor do contexto, valor em reais e descrição padrão, e leva ao Extrato do mês da data", async () => {
    const fd = formulario(valida);
    fd.set("household_id", "outra");
    fd.set("created_by", "outro");
    await expect(criarTransferencia(fd)).rejects.toThrow("REDIRECT /lancamentos?mes=11&ano=2026");
    const [insert] = banco.chamadasDe("transferencias", "insert");
    expect(insert.payload).toEqual({
      household_id: "h1",
      data: "2026-11-05",
      descricao: "Transferência",
      valor: 1250.9,
      conta_origem: ORIGEM,
      conta_destino: DESTINO,
      created_by: "u1",
    });
  });

  it("transferência retroativa leva ao Extrato do mês em que caiu", async () => {
    await expect(criarTransferencia(formulario({ ...valida, valor: "45,90", data: "2025-12-31" }))).rejects.toThrow(
      "REDIRECT /lancamentos?mes=12&ano=2025",
    );
    expect(banco.chamadasDe("transferencias", "insert")[0].payload).toMatchObject({ valor: 45.9 });
  });

  it("erro do banco não redireciona e não mostra o detalhe interno", async () => {
    banco.responder("transferencias", "insert", { error: { code: "23514", message: "violates check constraint transferencias_valor" } });
    const r = await criarTransferencia(formulario(valida));
    expect(r.error).toBeTruthy();
    expect(r.error).not.toMatch(/constraint/);
  });
});

describe("excluirTransferencia", () => {
  it("apaga filtrando por id e pela família do contexto", async () => {
    expect(await excluirTransferencia(TRANSFERENCIA)).toEqual({ error: null });
    expect(banco.chamadas).toHaveLength(1);
    expect(banco.chamadas[0]).toMatchObject({ tabela: "transferencias", op: "delete" });
    expect(banco.chamadas[0].filtros).toEqual([
      ["eq", "id", TRANSFERENCIA],
      ["eq", "household_id", "h1"],
    ]);
  });

  it("id inválido ou sem sessão não apaga nada", async () => {
    expect((await excluirTransferencia("abc")).error).toBeTruthy();
    estado.ctx = null;
    expect((await excluirTransferencia(TRANSFERENCIA)).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });
});
