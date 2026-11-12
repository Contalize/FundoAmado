import { describe, expect, it } from "vitest";
import { montarRestauracao } from "./restaurar";

const ID = "11111111-1111-4111-8111-111111111111";
const base = {
  created_by: "u1",
  id: ID,
  household_id: "h1",
  data: "2026-11-05",
  descricao: "Mercado",
  categoria_id: "c1",
  forma_pagamento_id: "f1",
  tipo: "Despesa",
  resp_type: "casal",
  valor: 87.5,
  status_pagamento: "Pago",
};

describe("montarRestauracao", () => {
  it("devolve só as colunas da lista, mantendo o autor", () => {
    const linha = montarRestauracao(
      {
        ...base,
        created_at: "2026-11-05T10:00:00Z",
        updated_at: "2026-11-05T10:00:00Z",
        anexo_path: "h1/x/arquivo.pdf",
        coluna_inventada: "x",
        obs: null,
      },
      "u1",
    );
    expect(linha).toEqual({ ...base, obs: null });
    expect(linha).not.toHaveProperty("anexo_path");
    expect(linha).not.toHaveProperty("created_at");
    expect(linha).not.toHaveProperty("coluna_inventada");
  });

  it("só o autor restaura: a linha de outra pessoa não passa para o nome de quem desfaz", () => {
    expect(montarRestauracao({ ...base, created_by: "outro" }, "u1")).toBeNull();
    expect(montarRestauracao({ ...base, created_by: undefined }, "u1")).toBeNull();
  });

  it("recusa o que não é um objeto", () => {
    for (const ruim of [null, undefined, "x", 5, [base]]) expect(montarRestauracao(ruim, "u1")).toBeNull();
  });

  it("recusa quando falta coluna obrigatória ou o id não é uuid", () => {
    for (const falta of Object.keys(base)) {
      const sem: Record<string, unknown> = { ...base };
      delete sem[falta];
      expect(montarRestauracao(sem, "u1"), falta).toBeNull();
    }
    expect(montarRestauracao({ ...base, id: "1 or 1=1" }, "u1")).toBeNull();
  });

  it("individual sem dono não volta (privacidade): precisa de resp_member_id", () => {
    expect(montarRestauracao({ ...base, resp_type: "member" }, "u1")).toBeNull();
    expect(montarRestauracao({ ...base, resp_type: "member", resp_member_id: "1 or 1=1" }, "u1")).toBeNull();
    expect(montarRestauracao({ ...base, resp_type: "member", resp_member_id: ID }, "u1")).not.toBeNull();
  });

  it("recusa texto com o tamanho do corte da auditoria (pode ter perdido o fim)", () => {
    expect(montarRestauracao({ ...base, obs: "a".repeat(300) }, "u1")).toBeNull();
    expect(montarRestauracao({ ...base, obs: "a".repeat(299) }, "u1")).not.toBeNull();
  });
});
