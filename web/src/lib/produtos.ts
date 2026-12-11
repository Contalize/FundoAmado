// Produto pelo código de barras (EAN). Primeiro o que a família já tem (catálogo e itens já bipados). Código ainda
// desconhecido: o app pergunta o nome ao Open Food Facts (decisão de 14/11/2026, que reverte a de 13/11 "nenhum código
// sai do app"). Vai só o número do código, do servidor; a Política de Privacidade (§4) diz isso. Acha comida
// conhecida e quase nenhuma ração (VISAO_PRODUTO §3.12): sem resposta, a pessoa dá o nome, como antes.

import { normalizar, tipoDePreco } from "@/lib/compras";
import { BASE_DO_EIXO, custoNormalizado, ehUnidade, fmtCusto, type UnidadeEmbalagem } from "@/lib/embalagem";
import { fmtBRL } from "@/lib/format";

// Tamanho de CADA unidade (400 g, 1,5 l, 30 m) e quantas vêm no pacote (12 rolos), como foram digitados. Nunca multiplica
// pela quantidade comprada.
export interface Tamanho {
  tamanho: number;
  unidade: UnidadeEmbalagem;
  pacote: number; // 1 quando não é multipacote
}

// Colunas pack_size/pack_unit/pack_count (0033) viram Tamanho; um sem o outro, ou valor fora da regra, não é tamanho.
export function tamanhoDe(size: unknown, unit: unknown, count?: unknown): Tamanho | null {
  const n = typeof size === "string" ? Number(size) : size;
  if (!(typeof n === "number" && Number.isFinite(n) && n > 0 && ehUnidade(unit))) return null;
  const c = typeof count === "string" ? Number(count) : count;
  const pacote = typeof c === "number" && Number.isInteger(c) && c >= 1 && c <= 999 ? c : 1;
  return { tamanho: n, unidade: unit, pacote };
}

// "400 g", "1,5 l", "12 × 30 m".
export const textoDoTamanho = (t: Tamanho): string =>
  `${t.pacote > 1 ? `${t.pacote} × ` : ""}${String(t.tamanho).replace(".", ",")} ${t.unidade}`;

// Uma compra anterior com tamanho, para "comparar com…" (cada uma com o próprio custo por base).
export interface CompraParecida {
  nome: string;
  ean: string | null;
  preco: number; // preço do pacote
  data: string; // AAAA-MM-DD
  embalagem: Tamanho;
}

// "Requeijão Cremoso 400g" → "requeijao cremoso": sem acento, sem o tamanho que vem no nome.
const TAMANHO_NO_NOME = /\b\d+(?:[.,]\d+)?\s*(?:kg|g|mg|ml|lt|l|un|und|m|cm)\b/g;
export const chaveDoNome = (nome: string): string =>
  normalizar(nome).replace(TAMANHO_NO_NOME, " ").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

// Compras anteriores do que parece ser o MESMO produto em outra embalagem (outro código de barras): as duas primeiras
// palavras do nome iguais ("requeijao cremoso"; "Requeijão Light" não entra). Nada é gravado: a pessoa vê e decide.
// `candidatas` vem da mais nova para a mais antiga; sai no máximo `max`, uma por código/tamanho.
export function comprasParecidas(nome: string, ean: string, candidatas: CompraParecida[], max = 5): CompraParecida[] {
  const base = chaveDoNome(nome).split(" ").filter(Boolean);
  if (base.length === 0) return [];
  const palavras = Math.min(2, base.length);
  const vistos = new Set<string>();
  const achadas: CompraParecida[] = [];
  for (const c of candidatas) {
    if (c.ean === ean) continue;
    const alvo = chaveDoNome(c.nome).split(" ").filter(Boolean);
    if (alvo.length < palavras || base.slice(0, palavras).join(" ") !== alvo.slice(0, palavras).join(" ")) continue;
    const id = `${c.ean ?? chaveDoNome(c.nome)}|${c.embalagem.tamanho}${c.embalagem.unidade}x${c.embalagem.pacote}`;
    if (vistos.has(id)) continue;
    vistos.add(id);
    achadas.push(c);
    if (achadas.length >= max) break;
  }
  return achadas;
}

// Em qual item da lista entra o produto bipado ("Leite" ← "Leite Integral Shefa 1 L")? Primeiro o item que já tem o mesmo
// código; senão, UM único item ainda não comprado cujo nome (sem acento nem tamanho) é o começo do nome do produto. Dois ou
// nenhum: sem sugestão, e a pessoa escolhe. Quem usa a sugestão a mostra (nunca troca o nome em silêncio).
export interface ItemParaSugerir {
  nome: string;
  ean: string | null;
  comprado: boolean;
}
export interface SugestaoDeItem {
  nome: string;
  motivo: "codigo" | "nome";
}
// O nome do item (sem acento nem tamanho) é o começo, por palavra inteira, do nome do produto?
export function abreONome(itemNome: string, nomeDoProduto: string): boolean {
  const chave = chaveDoNome(itemNome);
  const produto = chaveDoNome(nomeDoProduto);
  return chave !== "" && (produto === chave || produto.startsWith(`${chave} `));
}
export function sugerirItemDaLista(itens: ItemParaSugerir[], ean: string, nomeDoProduto: string): SugestaoDeItem | null {
  const mesmoCodigo = itens.find((i) => i.ean === ean);
  if (mesmoCodigo) return { nome: mesmoCodigo.nome, motivo: "codigo" };
  const comecam = itens.filter((i) => !i.comprado && abreONome(i.nome, nomeDoProduto));
  return comecam.length === 1 ? { nome: comecam[0].nome, motivo: "nome" } : null;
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
  // Só quando o preço pago foi por kg ou litro; sem o campo, é o de um pacote.
  tipo?: "kg" | "l";
}

// A última compra do ITEM ("Leite"), de qualquer marca: a mais nova com preço entre as compras de mesmo nome (sem
// acento nem caixa). Compras antigas em que o nome virou o do produto ("Leite Italac 1 L") não entram: não se reescreve
// dado gravado, e casar por prefixo juntaria leite condensado com leite.
export interface UltimaDoItem {
  preco: number;
  data: string; // AAAA-MM-DD
  embalagem: Tamanho | null;
  tipo?: "kg" | "l";
  ean: string | null;
  marca: string | null; // preenchida por quem lê o catálogo do código
}
export interface CompraDoItem {
  nome: string;
  ean: string | null;
  preco: number | string | null;
  comprado_em: string | null;
  quantidade?: string | null;
  pack_size?: number | string | null;
  pack_unit?: string | null;
  pack_count?: number | null;
}
export function ultimaDoItem(compras: CompraDoItem[], nome: string): UltimaDoItem | null {
  const chave = normalizar(nome);
  if (!chave) return null;
  const c = compras.find((i) => i.preco != null && i.comprado_em && normalizar(i.nome) === chave);
  if (!c) return null;
  const tipo = tipoDePreco(c.quantidade);
  return {
    preco: Number(c.preco),
    data: c.comprado_em!.slice(0, 10),
    embalagem: tamanhoDe(c.pack_size, c.pack_unit, c.pack_count),
    ...(tipo !== "pacote" ? { tipo } : {}),
    ean: c.ean,
    marca: null,
  };
}

// "Última vez: R$ 5,20 · R$ 0,52 / 100 ml (Italac) em 02/11". O custo por base só quando a compra tem tamanho.
export function textoDaUltimaDoItem(u: UltimaDoItem): string {
  const custo = !u.tipo && u.embalagem ? custoNormalizado({ preco: u.preco, ...u.embalagem }) : null;
  const preco = u.tipo ? `${fmtBRL(u.preco)}/${u.tipo === "l" ? "l" : "kg"}` : fmtBRL(u.preco);
  return `${preco}${custo ? ` · ${fmtCusto(custo.valor)} / ${BASE_DO_EIXO[custo.eixo]}` : ""}${u.marca ? ` (${u.marca})` : ""} em ${u.data.slice(8, 10)}/${u.data.slice(5, 7)}`;
}

// O que vai por baixo do nome do item na lista: a marca do código bipado ("Shefa") ou, sem marca, o nome do produto quando
// ele diz mais que o do item. O tamanho não entra: a linha já mostra "1 × 1 l". Sem código no catálogo, nada.
export function subtituloDoProduto(itemNome: string, produto: { name: string; brand: string | null } | undefined): string | null {
  if (!produto) return null;
  if (produto.brand) return produto.brand;
  return normalizar(produto.name) === normalizar(itemNome) ? null : produto.name;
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

// Texto que veio do cliente para o catálogo: sem caracteres de controle nem de direção, cortado em pontos de código (a
// coluna confere char_length; cortar no meio de um emoji deixaria meia letra).
export const textoParaCatalogo = (v: string, max: number): string =>
  Array.from((texto(v) ?? "")).slice(0, max).join("");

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
