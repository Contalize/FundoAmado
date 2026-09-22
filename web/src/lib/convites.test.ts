import { describe, expect, it } from "vitest";
import { estadoDoConvite } from "./convites";

const emDias = (dias: number) => new Date(Date.now() + dias * 86_400_000).toISOString();

describe("estadoDoConvite", () => {
  it("usado se tem used_at, mesmo ainda dentro do prazo", () => {
    expect(estadoDoConvite({ expires_at: emDias(3), used_at: emDias(-1) })).toBe("usado");
  });

  it("expirado se passou de expires_at e não foi usado", () => {
    expect(estadoDoConvite({ expires_at: emDias(-1), used_at: null })).toBe("expirado");
  });

  it("pendente se ainda não expirou e não foi usado", () => {
    expect(estadoDoConvite({ expires_at: emDias(3), used_at: null })).toBe("pendente");
  });
});
