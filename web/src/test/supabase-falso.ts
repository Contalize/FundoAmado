import { vi, type Mock } from "vitest";

// Falso do client do Supabase para testar server actions sem banco. Cada consulta que a action espera (`await`) fica
// registrada em `chamadas` com tabela, operação, payload e filtros, e devolve a resposta configurada para a tabela e a
// operação (ou para a RPC). Sem resposta configurada: select devolve [] (ou null com single/maybeSingle), o resto null.
//
//   import { criarSupabaseFalso } from "@/test/supabase-falso";
//   const banco = criarSupabaseFalso();
//   vi.mock("@/lib/supabase/server", () => ({ createClient: async () => banco.client }));
//   beforeEach(() => banco.limpar());
//   banco.responder("contas", "select", { data: [{ id: "c1" }] });
//   banco.responder("pagar_fatura", "rpc", { error: { code: "P0001", message: "Fatura já paga." } });
//   expect(banco.chamadasDe("contas", "update")[0].filtros).toContainEqual(["eq", "household_id", "h1"]);
//
// `auth` tem um vi.fn por método (getClaims, signInWithPassword, updateUser, signOut…), que por padrão devolve
// { data: null, error: null }: `banco.auth.getClaims.mockResolvedValue(...)` e `expect(banco.auth.signOut)...`.

export type Operacao = "select" | "insert" | "update" | "delete" | "upsert" | "rpc";

export interface Erro {
  code: string;
  message: string;
}

export interface Resposta {
  data?: unknown;
  error?: Erro | null;
  count?: number | null;
}

export interface Chamada {
  tabela: string; // na RPC, o nome da função
  op: Operacao;
  payload?: unknown; // linha(s) do insert/update/upsert; argumentos da RPC
  opcoes?: unknown; // { count, head } do select, { onConflict } do upsert, etc.
  colunas?: string; // o select, inclusive o que vem depois de insert/update
  filtros: unknown[][]; // ["eq", "id", "x"], ["in", "id", [...]], ["not", "col", "is", null], ["or", "a.eq.1"]
  modificadores: unknown[][]; // ["order", "data", {...}], ["limit", 1], ["returns"]
  unico?: "single" | "maybeSingle";
}

const FILTROS = new Set([
  "eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in", "not", "or", "filter", "match",
  "contains", "containedBy", "overlaps", "textSearch",
]);
const ESCRITAS = new Set(["insert", "update", "delete", "upsert"]);

function criarAuth(): Record<string, Mock> {
  const metodos = new Map<string, Mock>();
  return new Proxy({} as Record<string, Mock>, {
    get(_, prop) {
      if (typeof prop !== "string" || prop === "then") return undefined;
      if (!metodos.has(prop)) metodos.set(prop, vi.fn(async () => ({ data: null, error: null })));
      return metodos.get(prop);
    },
  });
}

export function criarSupabaseFalso() {
  const chamadas: Chamada[] = [];
  const respostas = new Map<string, Resposta | ((chamada: Chamada) => Resposta)>();
  let auth = criarAuth();
  const chave = (tabela: string, op: Operacao) => `${tabela}\u0000${op}`;

  function responder(c: Chamada): Resposta {
    const configurada = respostas.get(chave(c.tabela, c.op));
    if (typeof configurada === "function") return configurada(c);
    if (configurada) return configurada;
    if (c.unico) return { data: null };
    return { data: c.op === "select" || c.colunas !== undefined ? [] : null };
  }

  // Um construtor de consulta: todo método devolve o próprio construtor, e o `await` registra e responde.
  function consulta(chamada: Chamada): unknown {
    const construtor: unknown = new Proxy({}, {
      get(_, prop) {
        if (prop === "then") {
          return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => {
            chamadas.push(chamada);
            return Promise.resolve({ data: null, error: null, count: null, ...responder(chamada) }).then(ok, ko);
          };
        }
        if (typeof prop !== "string") return undefined;
        return (...args: unknown[]) => {
          if (prop === "select") {
            chamada.colunas = typeof args[0] === "string" ? args[0] : "*";
            if (chamada.op === "select") chamada.opcoes = args[1];
          } else if (ESCRITAS.has(prop)) {
            chamada.op = prop as Operacao;
            if (prop === "delete") chamada.opcoes = args[0];
            else [chamada.payload, chamada.opcoes] = args;
          } else if (prop === "single" || prop === "maybeSingle") {
            chamada.unico = prop;
          } else if (FILTROS.has(prop)) {
            chamada.filtros.push([prop, ...args]);
          } else {
            chamada.modificadores.push([prop, ...args]);
          }
          return construtor;
        };
      },
    });
    return construtor;
  }

  const client = {
    from: (tabela: string) => consulta({ tabela, op: "select", filtros: [], modificadores: [] }),
    rpc: (funcao: string, args?: unknown, opcoes?: unknown) =>
      consulta({ tabela: funcao, op: "rpc", payload: args, opcoes, filtros: [], modificadores: [] }),
    get auth() {
      return auth;
    },
  };

  return {
    client,
    chamadas,
    get auth() {
      return auth;
    },
    // Resposta fixa ou calculada a partir da chamada (para variar pelo filtro, pelo payload ou pela ordem).
    responder(tabela: string, op: Operacao, resposta: Resposta | ((chamada: Chamada) => Resposta)) {
      respostas.set(chave(tabela, op), resposta);
    },
    chamadasDe(tabela: string, op?: Operacao): Chamada[] {
      return chamadas.filter((c) => c.tabela === tabela && (op === undefined || c.op === op));
    },
    limpar() {
      chamadas.length = 0;
      respostas.clear();
      auth = criarAuth();
    },
  };
}

export type SupabaseFalso = ReturnType<typeof criarSupabaseFalso>;
