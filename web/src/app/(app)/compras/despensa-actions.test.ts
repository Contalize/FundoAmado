import { beforeEach, describe, expect, it, vi } from "vitest";
import { criarSupabaseFalso } from "@/test/supabase-falso";

const estado = vi.hoisted(() => ({ ctx: null as null | Record<string, unknown> }));
const banco = criarSupabaseFalso();

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => banco.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const adicionar = vi.hoisted(() => vi.fn());
vi.mock("./actions", () => ({ adicionarItemNatural: adicionar }));

import { reporDaDespensaParaLista } from "./despensa-actions";

const LISTA = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  estado.ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
  banco.limpar();
  adicionar.mockReset();
});

describe("reporDaDespensaParaLista", () => {
  it("manda para a lista sem mexer no estoque", async () => {
    adicionar.mockResolvedValue({ error: null, ids: ["i1"] });
    expect(await reporDaDespensaParaLista(LISTA, "Arroz", "2 kg")).toEqual({ error: null, itemCompraIds: ["i1"] });
    expect(adicionar).toHaveBeenCalledWith(LISTA, "2 kg Arroz");
    expect(banco.chamadas).toEqual([]);
  });

  it("lista inválida ou sem sessão não adiciona", async () => {
    expect((await reporDaDespensaParaLista("abc", "Arroz", "1")).error).toBeTruthy();
    estado.ctx = null;
    expect((await reporDaDespensaParaLista(LISTA, "Arroz", "1")).error).toBeTruthy();
    expect(adicionar).not.toHaveBeenCalled();
  });
});
