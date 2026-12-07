import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  rpc: vi.fn(async (): Promise<{ data?: unknown; error: null }> => ({ error: null })),
  insert: vi.fn(async (chamada: { tabela: string; linhas: unknown }) => ({ error: null, chamada })),
  aceite: vi.fn(async () => null),
  nome: vi.fn(async () => null),
  familia: null as null | Record<string, unknown>,
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: estado.rpc,
    from: (tabela: string) => ({ insert: (linhas: unknown) => estado.insert({ tabela, linhas }) }),
    auth: { getClaims: async () => ({ data: { claims: { sub: "user-1" } } }) },
  }),
}));
vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.familia }));
vi.mock("@/lib/termos", () => ({ registrarAceite: estado.aceite }));
vi.mock("@/lib/perfil", () => ({ salvarNomeExibicao: estado.nome }));

import { criarFamilia, entrarComConvite } from "./actions";

const formulario = (campos: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  return fd;
};

beforeEach(() => {
  estado.rpc.mockClear();
  estado.insert.mockClear();
  estado.aceite.mockClear();
  estado.nome.mockClear();
  estado.familia = null;
});

describe("entrarComConvite (QUA-13)", () => {
  it("código fora do formato: recusa antes de gravar o aceite dos termos e o nome", async () => {
    for (const code of ["abc", "ABCDEF12345", "ABCDEF12345G", "ABCD-EF12-3456"]) {
      const r = await entrarComConvite({ error: null }, formulario({ displayName: "Mariana", code }));
      expect(r.error).toBe("Convite inválido ou expirado.");
    }
    expect(estado.aceite).not.toHaveBeenCalled();
    expect(estado.nome).not.toHaveBeenCalled();
    expect(estado.rpc).not.toHaveBeenCalled();
  });

  it("quem já tem família não grava nada", async () => {
    estado.familia = { householdId: "h1" };
    const r = await entrarComConvite({ error: null }, formulario({ displayName: "Mariana", code: "ABCDEF123456" }));
    expect(r.error).toBe("Você já pertence a uma família.");
    expect(estado.aceite).not.toHaveBeenCalled();
    expect(estado.nome).not.toHaveBeenCalled();
  });

  it("código válido (minúsculas e espaços valem): grava e aceita o convite", async () => {
    await expect(
      entrarComConvite({ error: null }, formulario({ displayName: "Mariana", code: " abcdef123456 " })),
    ).rejects.toThrow("REDIRECT /dashboard");
    expect(estado.aceite).toHaveBeenCalled();
    expect(estado.rpc).toHaveBeenCalledWith("accept_invite", { invite_code: "ABCDEF123456" });
  });
});

describe("criarFamilia", () => {
  it("'Só eu': o espaço leva o nome da pessoa e não pede nome de família", async () => {
    await expect(criarFamilia({ error: null }, formulario({ displayName: "Afonso", solo: "1" }))).rejects.toThrow(
      "REDIRECT /dashboard",
    );
    expect(estado.rpc).toHaveBeenCalledWith("create_household", { household_name: "Afonso" });
  });

  it("'Eu e outra pessoa': usa o nome do espaço informado", async () => {
    await expect(
      criarFamilia({ error: null }, formulario({ displayName: "Afonso", familyName: "Afonso & Mariana" })),
    ).rejects.toThrow("REDIRECT /dashboard");
    expect(estado.rpc).toHaveBeenCalledWith("create_household", { household_name: "Afonso & Mariana" });
  });

  it("família nova já ganha as categorias sugeridas (Pedágio, Manutenção do carro, Seguro/IPVA)", async () => {
    estado.rpc.mockResolvedValueOnce({ data: "h-nova", error: null });
    await expect(criarFamilia({ error: null }, formulario({ displayName: "Afonso", solo: "1" }))).rejects.toThrow(
      "REDIRECT /dashboard",
    );
    expect(estado.insert).toHaveBeenCalledWith({
      tabela: "categorias",
      linhas: [
        { household_id: "h-nova", nome: "Transporte - Pedágio", nivel1: "Despesa Variável", nivel2: "Transporte" },
        { household_id: "h-nova", nome: "Transporte - Manutenção do carro", nivel1: "Despesa Variável", nivel2: "Transporte" },
        { household_id: "h-nova", nome: "Transporte - Seguro/IPVA", nivel1: "Despesa Variável", nivel2: "Transporte" },
      ],
    });
  });

  it("sem 'Só eu' e sem nome do espaço, recusa e não cria nada", async () => {
    const r = await criarFamilia({ error: null }, formulario({ displayName: "Afonso" }));
    expect(r.error).toBe("Dê um nome ao espaço de vocês.");
    expect(estado.rpc).not.toHaveBeenCalled();
  });
});
