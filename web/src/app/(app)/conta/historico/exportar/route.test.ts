import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  ctx: null as null | Record<string, unknown>,
  resposta: { data: [] as unknown[], error: null as null | { code: string; message: string } },
  filtros: [] as [string, unknown][],
}));

vi.mock("@/lib/household", () => ({ getHouseholdContext: async () => estado.ctx }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    const consulta = {
      select: () => consulta,
      eq: (coluna: string, valor: unknown) => {
        estado.filtros.push([coluna, valor]);
        return consulta;
      },
      order: () => consulta,
      range: () => consulta,
      returns: async () => estado.resposta,
    };
    return { from: () => consulta };
  },
}));

import { GET } from "./route";

const ctx = {
  userId: "u1",
  householdId: "h1",
  members: [
    { user_id: "u1", profiles: { display_name: "Afonso" } },
    { user_id: "u2", profiles: { display_name: "Mariana" } },
  ],
};

beforeEach(() => {
  estado.ctx = ctx;
  estado.filtros = [];
  estado.resposta = { data: [], error: null };
});

describe("GET /conta/historico/exportar", () => {
  it("sem sessão, 401", async () => {
    estado.ctx = null;
    expect((await GET()).status).toBe(401);
  });

  it("CSV com BOM, cabeçalho, autor pelo ator_id e célula de fórmula neutralizada", async () => {
    estado.resposta = {
      data: [
        {
          id: 2,
          em: "2026-10-10T15:00:00Z",
          ator_id: "u2",
          ator_nome: "Afonso", // nome gravado "trocado": vale o do ator_id
          tabela: "lancamentos",
          registro_id: "r1",
          titulo: "=HYPERLINK(\"x\")",
          acao: "DELETE",
          antes: { valor: 100 },
          depois: null,
        },
        {
          id: 3,
          em: "2026-10-10T16:00:00Z",
          ator_id: null,
          ator_nome: null,
          tabela: "contas",
          registro_id: null,
          titulo: "Nubank",
          acao: "INSERT",
          antes: null,
          depois: { nome: "Nubank" },
        },
      ],
      error: null,
    };
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/csv");
    expect(res.headers.get("Content-Disposition")).toMatch(/^attachment; filename="historico-fundo-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(res.headers.get("Cache-Control")).toBe("no-store");

    // res.text() descarta o BOM: confere nos bytes (o Excel em português precisa dele para ler os acentos).
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const texto = new TextDecoder("utf-8", { ignoreBOM: false }).decode(bytes);
    const linhas = texto.trimEnd().split("\r\n");
    expect(linhas[0]).toBe("id;quando_utc;quem;ator_id;tabela;registro_id;titulo;acao;antes;depois");
    expect(linhas[1]).toContain(";Mariana;u2;lancamentos;r1;");
    expect(linhas[1]).toContain(`"'=HYPERLINK(""x"")"`); // fórmula virou texto
    expect(linhas[1]).toContain(`"{""valor"":100}"`);
    expect(linhas[2]).toContain(";banco de dados;;contas;;Nubank;INSERT;");
  });

  it("só consulta a família do usuário", async () => {
    await GET();
    expect(estado.filtros).toContainEqual(["household_id", "h1"]);
  });

  it("falha do banco vira 500 com mensagem, nunca um arquivo pela metade", async () => {
    estado.resposta = { data: null as never, error: { code: "PGRST205", message: "sem tabela" } };
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.text()).toContain("0010");
  });
});
