import { beforeEach, describe, expect, it, vi } from "vitest";

type Erro = { code: string; message: string };

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  cuidadoAtual: { intervalo_dias: 365 } as null | { intervalo_dias: number | null },
  erroLeitura: null as null | Erro,
  // O que o update devolve pelo `.select("id")`: as linhas que mudaram.
  atualizadas: [{ id: "x" }] as { id: string }[],
  // Erros que as próximas escritas devolvem, em ordem (vazio: nenhuma falha).
  errosDeEscrita: [] as Erro[],
  chamadas: [] as { tabela: string; op: string; arg: unknown; filtros: [string, unknown][] }[],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("@/lib/periodo", async (original) => ({
  ...(await original<typeof import("@/lib/periodo")>()),
  hojeSP: () => "2026-11-14",
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabela: string) => {
      const chamada = { tabela, op: "select", arg: undefined as unknown, filtros: [] as [string, unknown][] };
      const proxy: unknown = new Proxy(() => {}, {
        get(_, prop: string) {
          if (prop === "then") {
            return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
              estado.chamadas.push(chamada);
              const res =
                chamada.op === "select"
                  ? { data: estado.cuidadoAtual, error: estado.erroLeitura }
                  : { data: chamada.op === "update" ? estado.atualizadas : null, error: estado.errosDeEscrita.shift() ?? null };
              return Promise.resolve(res).then(ok, ko);
            };
          }
          if (prop === "insert" || prop === "update") {
            return (arg: unknown) => {
              chamada.op = prop;
              chamada.arg = arg;
              return proxy;
            };
          }
          if (prop === "delete") {
            return () => {
              chamada.op = "delete";
              return proxy;
            };
          }
          if (prop === "eq") {
            return (col: string, val: unknown) => {
              chamada.filtros.push([col, val]);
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

import { criarCuidado, marcarCuidadoFeito, salvarPet } from "./actions";

const PET = "11111111-1111-4111-8111-111111111111";
const CUIDADO = "22222222-2222-4222-8222-222222222222";
const form = (campos: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  estado.ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
  estado.cuidadoAtual = { intervalo_dias: 365 };
  estado.erroLeitura = null;
  estado.atualizadas = [{ id: "x" }];
  estado.errosDeEscrita = [];
  estado.chamadas = [];
});

describe("salvarPet", () => {
  it("valida nome, espécie, peso e nascimento antes de ir ao banco", async () => {
    expect((await salvarPet(form({ nome: "   ", especie: "cao" }))).error).toMatch(/nome/i);
    expect((await salvarPet(form({ nome: "a".repeat(41), especie: "cao" }))).error).toMatch(/nome/i);
    expect((await salvarPet(form({ nome: "Rex", especie: "peixe" }))).error).toMatch(/espécie/i);
    expect((await salvarPet(form({ nome: "Rex", especie: "cao", peso_kg: "0" }))).error).toMatch(/Peso/);
    expect((await salvarPet(form({ nome: "Rex", especie: "cao", peso_kg: "250" }))).error).toMatch(/Peso/);
    expect((await salvarPet(form({ nome: "Rex", especie: "cao", nascido_em: "2026-11-15" }))).error).toMatch(/nascimento/);
    expect((await salvarPet(form({ nome: "Rex", especie: "cao", nascido_em: "1979-12-31" }))).error).toMatch(/nascimento/);
    expect((await salvarPet(form({ nome: "Rex", especie: "cao", nascido_em: "2025-02-31" }))).error).toMatch(/nascimento/);
    expect((await salvarPet(form({ nome: "Rex", especie: "cao", nascido_em: "2025-99-99" }))).error).toMatch(/nascimento/);
    expect(estado.chamadas).toHaveLength(0);
  });

  it("cria com household_id e created_by do contexto", async () => {
    const r = await salvarPet(form({ nome: "Mel", especie: "gato", nascido_em: "2024-05-10", peso_kg: "4,25" }));
    expect(r).toEqual({ error: null });
    expect(estado.chamadas).toHaveLength(1);
    expect(estado.chamadas[0]).toMatchObject({
      tabela: "pets",
      op: "insert",
      arg: {
        nome: "Mel",
        especie: "gato",
        nascido_em: "2024-05-10",
        peso_kg: 4.25,
        household_id: "h1",
        created_by: "u1",
      },
    });
  });

  it("edita filtrando por id e household_id", async () => {
    const r = await salvarPet(form({ id: PET, nome: "Mel", especie: "gato", nascido_em: "", peso_kg: "" }));
    expect(r).toEqual({ error: null });
    expect(estado.chamadas).toHaveLength(1);
    expect(estado.chamadas[0]).toMatchObject({
      tabela: "pets",
      op: "update",
      arg: { nome: "Mel", especie: "gato", nascido_em: null, peso_kg: null },
      filtros: [
        ["id", PET],
        ["household_id", "h1"],
      ],
    });
  });

  it("editar pet que não existe mais (ou de outra família) não vira \"salvo\"", async () => {
    estado.atualizadas = [];
    const r = await salvarPet(form({ id: PET, nome: "Mel", especie: "gato", nascido_em: "", peso_kg: "" }));
    expect(r.error).toMatch(/não existe mais/);
  });

  it("espécie herdada do protótipo e peso que arredonda para fora da faixa são recusados", async () => {
    expect((await salvarPet(form({ nome: "Rex", especie: "toString" }))).error).toMatch(/espécie/i);
    expect((await salvarPet(form({ nome: "Rex", especie: "cao", peso_kg: "199.999" }))).error).toMatch(/peso/i);
    expect((await salvarPet(form({ nome: "Rex", especie: "cao", peso_kg: "0.004" }))).error).toMatch(/peso/i);
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("criarCuidado", () => {
  it("usa rótulo e intervalo sugerido do tipo quando nome e intervalo vêm em branco", async () => {
    const r = await criarCuidado(PET, form({ tipo: "vacina", nome: "", feito_em: "2026-11-14", proximo_em: "", intervalo_dias: "" }));
    expect(r).toEqual({ error: null });
    expect(estado.chamadas).toHaveLength(1);
    expect(estado.chamadas[0]).toMatchObject({
      tabela: "pet_cuidados",
      op: "insert",
      arg: {
        household_id: "h1",
        pet_id: PET,
        tipo: "vacina",
        nome: "Vacina",
        feito_em: "2026-11-14",
        proximo_em: "2027-11-14",
        intervalo_dias: 365,
        created_by: "u1",
      },
    });
  });

  it("recusa data inexistente, feito_em futuro e cuidado sem datas", async () => {
    expect((await criarCuidado(PET, form({ tipo: "vacina", feito_em: "2025-02-31" }))).error).toMatch(/Data inválida/);
    expect((await criarCuidado(PET, form({ tipo: "vacina", proximo_em: "2025-99-99" }))).error).toMatch(/Data inválida/);
    expect((await criarCuidado(PET, form({ tipo: "vacina", feito_em: "2026-11-15" }))).error).toMatch(/futura/);
    expect((await criarCuidado(PET, form({ tipo: "banho_tosa", feito_em: "", proximo_em: "" }))).error).toMatch(/quando foi feito/);
    expect(estado.chamadas).toHaveLength(0);
  });

  it("ração: só o intervalo já basta (a conta começa hoje) e o nome vem do tipo", async () => {
    const r = await criarCuidado(PET, form({ tipo: "racao", nome: "", feito_em: "", proximo_em: "", intervalo_dias: "30" }));
    expect(r).toEqual({ error: null });
    expect(estado.chamadas[0]).toMatchObject({
      op: "insert",
      arg: { tipo: "racao", nome: "Ração", feito_em: null, proximo_em: "2026-12-14", intervalo_dias: 30 },
    });
  });

  it("ração sem nada preenchido usa a sugestão de 30 dias", async () => {
    await criarCuidado(PET, form({ tipo: "racao" }));
    expect(estado.chamadas[0].arg).toMatchObject({ intervalo_dias: 30, proximo_em: "2026-12-14" });
  });

  it("antes da 0034 (check do tipo recusa 'racao'): grava como 'outro', com o nome Ração", async () => {
    estado.errosDeEscrita = [{ code: "23514", message: "violates check constraint pet_cuidados_tipo_check" }];
    const r = await criarCuidado(PET, form({ tipo: "racao", intervalo_dias: "30" }));
    expect(r).toEqual({ error: null });
    expect(estado.chamadas).toHaveLength(2);
    expect(estado.chamadas[0].arg).toMatchObject({ tipo: "racao" });
    expect(estado.chamadas[1].arg).toMatchObject({ tipo: "outro", nome: "Ração", intervalo_dias: 30 });
  });

  it("outro erro de gravação não é repetido nem engolido", async () => {
    estado.errosDeEscrita = [{ code: "23503", message: "foreign key" }];
    const r = await criarCuidado(PET, form({ tipo: "racao", intervalo_dias: "30" }));
    expect(r.error).toBeTruthy();
    expect(estado.chamadas).toHaveLength(1);
  });

  it("tipo sem intervalo sugerido e sem data continua recusado", async () => {
    expect((await criarCuidado(PET, form({ tipo: "consulta" }))).error).toMatch(/quando foi feito/);
    expect(estado.chamadas).toHaveLength(0);
  });
});

describe("marcarCuidadoFeito", () => {
  it("avança feito_em para hoje e calcula proximo_em pelo intervalo_dias do banco", async () => {
    estado.cuidadoAtual = { intervalo_dias: 90 };
    const r = await marcarCuidadoFeito(CUIDADO);
    expect(r).toEqual({ error: null });
    expect(estado.chamadas).toHaveLength(2);
    expect(estado.chamadas[1]).toMatchObject({
      tabela: "pet_cuidados",
      op: "update",
      arg: { feito_em: "2026-11-14", proximo_em: "2027-02-12" },
      filtros: [
        ["id", CUIDADO],
        ["household_id", "h1"],
      ],
    });
  });

  it("quando não repete (intervalo_dias null), grava proximo_em null", async () => {
    estado.cuidadoAtual = { intervalo_dias: null };
    const r = await marcarCuidadoFeito(CUIDADO);
    expect(r).toEqual({ error: null });
    expect(estado.chamadas[1]).toMatchObject({
      op: "update",
      arg: { feito_em: "2026-11-14", proximo_em: null },
    });
  });
});
