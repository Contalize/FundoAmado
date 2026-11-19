import { beforeEach, describe, expect, it, vi } from "vitest";
import { criarSupabaseFalso } from "@/test/supabase-falso";

const estado = vi.hoisted(() => ({ ctx: null as null | Record<string, unknown> }));
const banco = criarSupabaseFalso();

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => banco.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { gerarConvite, revogarConvite } from "./convite-actions";

const CONVITE = "11111111-1111-4111-8111-111111111111";
const cheia = { code: "P0001", message: "Esta família já tem 2 pessoas. Não é possível gerar novos convites." };
const interno = { code: "42501", message: "permission denied for function create_invite" };

beforeEach(() => {
  estado.ctx = { userId: "u1", householdId: "h1", memberId: "m1", members: [] };
  banco.limpar();
});

describe("gerarConvite", () => {
  it("sem família não chama a RPC", async () => {
    estado.ctx = null;
    const r = await gerarConvite();
    expect(r.error).toBeTruthy();
    expect(r.code).toBeUndefined();
    expect(banco.chamadas).toEqual([]);
  });

  it("gera para a família do contexto e devolve o código", async () => {
    banco.responder("create_invite", "rpc", { data: "ABC123" });
    expect(await gerarConvite()).toEqual({ error: null, code: "ABC123" });
    expect(banco.chamadasDe("create_invite", "rpc")[0].payload).toEqual({ target_household_id: "h1" });
  });

  it("erro P0001 chega como mensagem; outro erro vira a genérica", async () => {
    banco.responder("create_invite", "rpc", { error: cheia });
    expect(await gerarConvite()).toEqual({ error: cheia.message });

    banco.responder("create_invite", "rpc", { error: interno });
    const r = await gerarConvite();
    expect(r.error).toBeTruthy();
    expect(r.error).not.toMatch(/permission denied/);
  });
});

describe("revogarConvite", () => {
  it("id inválido não chama a RPC", async () => {
    for (const id of ["", "abc", `${CONVITE}x`, "'; drop table invites; --"]) {
      expect((await revogarConvite(id)).error, id).toBeTruthy();
    }
    expect(banco.chamadas).toEqual([]);
  });

  it("sem família não chama a RPC", async () => {
    estado.ctx = null;
    expect((await revogarConvite(CONVITE)).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });

  it("revoga na família do contexto", async () => {
    expect(await revogarConvite(CONVITE)).toEqual({ error: null });
    expect(banco.chamadasDe("revoke_invite", "rpc")[0].payload).toEqual({ target_household_id: "h1", invite_id: CONVITE });
  });

  it("erro P0001 chega como mensagem; outro erro vira a genérica", async () => {
    banco.responder("revoke_invite", "rpc", { error: { code: "P0001", message: "Sem permissão para revogar convites desta família." } });
    expect(await revogarConvite(CONVITE)).toEqual({ error: "Sem permissão para revogar convites desta família." });

    banco.responder("revoke_invite", "rpc", { error: interno });
    const r = await revogarConvite(CONVITE);
    expect(r.error).toBeTruthy();
    expect(r.error).not.toMatch(/permission denied/);
  });
});
