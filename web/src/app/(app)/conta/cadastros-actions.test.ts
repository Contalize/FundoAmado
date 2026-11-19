import { beforeEach, describe, expect, it, vi } from "vitest";
import { criarSupabaseFalso } from "@/test/supabase-falso";

const estado = vi.hoisted(() => ({ ctx: null as null | Record<string, unknown> }));
const banco = criarSupabaseFalso();

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => banco.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { excluirCategoria, excluirForma } from "./cadastros-actions";

const ID = "11111111-1111-4111-8111-111111111111";
const emUso = { code: "23503", message: 'update or delete on table "categorias" violates foreign key constraint' };

beforeEach(() => {
  estado.ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
  banco.limpar();
});

describe("excluirCategoria", () => {
  it("exclui filtrando por id e família", async () => {
    expect(await excluirCategoria(ID)).toEqual({ error: null });
    const [del] = banco.chamadasDe("categorias", "delete");
    expect(del.filtros).toEqual([
      ["eq", "id", ID],
      ["eq", "household_id", "h1"],
    ]);
  });

  // Categoria não tem "arquivar": em uso, a saída que a mensagem oferece é renomear.
  it("categoria em uso (23503) explica que está em uso e sugere renomear, sem o detalhe do banco", async () => {
    banco.responder("categorias", "delete", { error: emUso });
    const r = await excluirCategoria(ID);
    expect(r.error).toMatch(/em uso/i);
    expect(r.error).toMatch(/Renomeie/);
    expect(r.error).not.toMatch(/foreign key/);
  });

  it("id inválido ou sem sessão não vai ao banco", async () => {
    expect((await excluirCategoria("abc")).error).toBeTruthy();
    estado.ctx = null;
    expect((await excluirCategoria(ID)).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });
});

describe("excluirForma", () => {
  it("forma em uso (23503) explica que está em uso e sugere renomear", async () => {
    banco.responder("formas_pagamento", "select", { data: { nome: "Pix" } });
    banco.responder("formas_pagamento", "delete", { error: { ...emUso, message: "violates foreign key constraint" } });
    const r = await excluirForma(ID);
    expect(r.error).toMatch(/em uso/i);
    expect(r.error).toMatch(/Renomeie/);
    expect(banco.chamadasDe("formas_pagamento", "delete")[0].filtros).toContainEqual(["eq", "household_id", "h1"]);
  });

  it("forma sem uso é excluída", async () => {
    banco.responder("formas_pagamento", "select", { data: { nome: "Pix" } });
    expect(await excluirForma(ID)).toEqual({ error: null });
    expect(banco.chamadasDe("formas_pagamento", "delete")).toHaveLength(1);
  });

  it("\"Crédito\" nunca é excluída (liga o parcelamento no cartão)", async () => {
    banco.responder("formas_pagamento", "select", { data: { nome: "Crédito" } });
    expect((await excluirForma(ID)).error).toMatch(/Crédito/);
    expect(banco.chamadasDe("formas_pagamento", "delete")).toEqual([]);
  });

  it("forma de outra família (a leitura não acha) não é excluída", async () => {
    banco.responder("formas_pagamento", "select", { data: null });
    expect((await excluirForma(ID)).error).toBeTruthy();
    expect(banco.chamadasDe("formas_pagamento", "select")[0].filtros).toContainEqual(["eq", "household_id", "h1"]);
    expect(banco.chamadasDe("formas_pagamento", "delete")).toEqual([]);
  });
});
