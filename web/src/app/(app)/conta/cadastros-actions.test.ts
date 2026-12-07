import { beforeEach, describe, expect, it, vi } from "vitest";
import { criarSupabaseFalso } from "@/test/supabase-falso";

const estado = vi.hoisted(() => ({ ctx: null as null | Record<string, unknown> }));
const banco = criarSupabaseFalso();

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => banco.client }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { adicionarCategoriasSugeridas, criarCategoria, excluirCategoria, excluirForma } from "./cadastros-actions";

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

const fd = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
};

describe("criarCategoria: mesma categoria com outra grafia", () => {
  beforeEach(() => {
    banco.responder("categorias", "select", (c) =>
      c.unico ? { data: { id: "mae" } } : { data: [{ id: "cat-pedagio", nome: "Transporte - Pedágio", nivel1: "Despesa Variável", nivel2: "Transporte" }] },
    );
  });

  it("no lançamento (usarExistente): não cria, devolve a existente para ser escolhida", async () => {
    const r = await criarCategoria(fd({ nome: "pedagio ", pai: "Transporte", grupo: "Despesa Variável", usarExistente: "1" }));
    expect(r).toEqual({ error: null, id: "cat-pedagio", existente: { nome: "Transporte - Pedágio", nivel1: "Despesa Variável" } });
    expect(banco.chamadasDe("categorias", "insert")).toEqual([]);
    // A busca da existente é só na família da sessão.
    expect(banco.chamadasDe("categorias", "select").every((c) => c.filtros.some((f) => f[1] === "household_id" && f[2] === "h1"))).toBe(true);
  });

  it("na tela de categorias: recusa dizendo onde ela já está", async () => {
    const r = await criarCategoria(fd({ nome: "PEDÁGIO", pai: "Transporte", grupo: "Despesa Variável" }));
    expect(r.error).toBe("Já existe “Pedágio” em Transporte.");
    expect(banco.chamadasDe("categorias", "insert")).toEqual([]);
  });

  it("nome novo é criado com a família da sessão", async () => {
    banco.responder("categorias", "insert", { data: { id: "nova" } });
    const r = await criarCategoria(fd({ nome: "Lava-jato", pai: "Transporte", grupo: "Despesa Variável", usarExistente: "1" }));
    expect(r).toEqual({ error: null, id: "nova" });
    expect(banco.chamadasDe("categorias", "insert")[0].payload).toEqual({
      household_id: "h1",
      nome: "Transporte - Lava-jato",
      nivel1: "Despesa Variável",
      nivel2: "Transporte",
    });
  });
});

describe("adicionarCategoriasSugeridas", () => {
  it("adiciona só as que faltam, sem duplicar no banco (conflito ignorado), e diz quais", async () => {
    banco.responder("categorias", "select", { data: [{ nome: "transporte - pedagio" }] });
    banco.responder("categorias", "upsert", {
      data: [{ nome: "Transporte - Manutenção do carro" }, { nome: "Transporte - Seguro/IPVA" }],
    });
    const r = await adicionarCategoriasSugeridas();
    expect(r).toEqual({ error: null, adicionadas: ["Manutenção do carro", "Seguro/IPVA"] });
    const [up] = banco.chamadasDe("categorias", "upsert");
    expect(up.payload).toEqual([
      { household_id: "h1", nome: "Transporte - Manutenção do carro", nivel1: "Despesa Variável", nivel2: "Transporte" },
      { household_id: "h1", nome: "Transporte - Seguro/IPVA", nivel1: "Despesa Variável", nivel2: "Transporte" },
    ]);
    expect(up.opcoes).toEqual({ onConflict: "household_id,nome", ignoreDuplicates: true });
    expect(banco.chamadasDe("categorias", "select")[0].filtros).toContainEqual(["eq", "household_id", "h1"]);
  });

  it("todas já existem: não escreve nada", async () => {
    banco.responder("categorias", "select", {
      data: [{ nome: "Transporte - Pedágio" }, { nome: "Transporte - Manutenção do carro" }, { nome: "Transporte - Seguro/IPVA" }],
    });
    expect(await adicionarCategoriasSugeridas()).toEqual({ error: null, adicionadas: [] });
    expect(banco.chamadasDe("categorias", "upsert")).toEqual([]);
  });

  it("sem sessão não vai ao banco", async () => {
    estado.ctx = null;
    expect((await adicionarCategoriasSugeridas()).error).toBeTruthy();
    expect(banco.chamadas).toEqual([]);
  });
});
