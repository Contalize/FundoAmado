// Produto pelo código de barras (EAN). Primeiro o que a família já tem (catálogo e itens já bipados). Código ainda
// desconhecido: o app pergunta o nome ao Open Food Facts (decisão de 14/11/2026, que reverte a de 13/11 "nenhum código
// sai do app"). Vai só o número do código, do servidor; a Política de Privacidade (§4) diz isso. Acha comida
// conhecida e quase nenhuma ração (VISAO_PRODUTO §3.12): sem resposta, a pessoa dá o nome, como antes.

import { ehUnidade, type UnidadeEmbalagem } from "@/lib/embalagem";
import { fmtBRL } from "@/lib/format";

// Tamanho da unidade (400 g, 1,5 l, 12 un), como foi digitado. Nunca multiplica pela quantidade comprada.
export interface Tamanho {
  tamanho: number;
  unidade: UnidadeEmbalagem;
}

// Colunas pack_size/pack_unit (0033) viram Tamanho; um sem o outro, ou valor fora da regra, não é tamanho.
export function tamanhoDe(size: unknown, unit: unknown): Tamanho | null {
  const n = typeof size === "string" ? Number(size) : size;
  return typeof n === "number" && Number.isFinite(n) && n > 0 && ehUnidade(unit) ? { tamanho: n, unidade: unit } : null;
}

export interface Produto {
  ean: string;
  nome: string;
  marca: string | null;
  categoria: string | null;
  imagemUrl: string | null;
  unidade: string | null;
  // Último tamanho informado para este código (só sugestão: o tamanho de cada compra fica na própria compra).
  embalagem?: Tamanho | null;
  ultimoPreco?: number | null;
  // O nome veio do Open Food Facts, não da família: a tela avisa e deixa corrigir antes de salvar.
  sugerido?: boolean;
}

// Um preço pago, do item já comprado (itens_compra): o histórico não é tabela, são as compras passadas.
export interface PrecoPago {
  preco: number;
  data: string; // AAAA-MM-DD
  embalagem?: Tamanho | null; // tamanho daquela compra; compras anteriores à 0033 não têm
}

export const normalizarEan = (bruto: string): string | null => {
  const ean = bruto.replace(/\D/g, "");
  return /^\d{8,14}$/.test(ean) ? ean : null;
};

// A base é editável por qualquer pessoa: caracteres de controle e de direção de texto viram espaço (um \u0000
// faria a gravação falhar sem explicação; um U+202E inverteria o nome na tela).
const texto = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const limpo = v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ").trim();
  return limpo || null;
};

// Resposta de GET /api/v2/product/{ean}.json do Open Food Facts. Sem imagem de propósito: mostrá-la faria o
// navegador da pessoa falar direto com o servidor deles.
export function adaptarOpenFoodFacts(ean: string, json: unknown): Produto | null {
  const raiz = json as { status?: unknown; product?: Record<string, unknown> } | null;
  if (!raiz || raiz.status !== 1 || !raiz.product) return null;
  const p = raiz.product;
  const nome = texto(p.product_name_pt) ?? texto(p.product_name) ?? texto(p.generic_name_pt) ?? texto(p.generic_name);
  if (!nome) return null;
  const unidade = texto(p.quantity);
  return {
    ean,
    // O campo do nome na tela aceita 80: a quantidade ("395 g") entra quando o nome ainda não a traz.
    nome: (unidade && !nome.toLowerCase().includes(unidade.toLowerCase()) ? `${nome} ${unidade}` : nome).slice(0, 80),
    marca: texto(p.brands)?.split(",")[0]?.trim().slice(0, 80) ?? null,
    categoria: null,
    imagemUrl: null,
    unidade: unidade?.slice(0, 20) ?? null,
    sugerido: true,
  };
}

// "Últimas: R$ 5,90 em 02/11 · R$ 5,49 em 20/10 · menor R$ 5,29". Sem compra com preço, nada.
export function textoDoHistorico(historico: PrecoPago[]): string | null {
  if (historico.length === 0) return null;
  const brl = fmtBRL;
  const dia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  const ultimas = historico.slice(0, 3).map((h) => `${brl(h.preco)} em ${dia(h.data)}`);
  const menor = Math.min(...historico.map((h) => h.preco));
  const mostraMenor = historico.length > 1 && menor < historico[0].preco;
  return `${historico.length === 1 ? "Última" : "Últimas"}: ${ultimas.join(" · ")}${mostraMenor ? ` · menor ${brl(menor)}` : ""}`;
}
