// Custo por embalagem: compara tamanhos diferentes pelo preço de 100 g, 100 ml, 1 metro ou 1 unidade. Lógica pura, sem banco.
// O tamanho da embalagem NUNCA vai para itens_compra.quantidade (o subtotal multiplicaria o preço por 400).

import { fmtBRL } from "./format";

export type UnidadeEmbalagem = "g" | "kg" | "ml" | "l" | "m" | "un";
// O comparador aceita ainda cm (gravado como metro) e folhas (não é gravado: o banco não tem essa unidade).
export type UnidadeComparar = UnidadeEmbalagem | "cm" | "folhas";
export type Eixo = "massa" | "volume" | "comprimento" | "unidade" | "folhas";

export interface Embalagem {
  preco: number; // preço da embalagem inteira (do pacote todo)
  tamanho: number; // tamanho DE CADA unidade: 400 (g), 1,5 (kg), 30 (m)...
  unidade: UnidadeComparar;
  // Quantas unidades vêm no pacote (12 rolos de 30 m: tamanho 30, unidade m, pacote 12). Ausente = 1. Não é a quantidade
  // comprada: levar 2 pacotes não muda o custo por base.
  pacote?: number;
}

export const UNIDADES: UnidadeEmbalagem[] = ["g", "kg", "ml", "l", "m", "un"];
export const UNIDADES_COMPARAR: UnidadeComparar[] = [...UNIDADES, "cm", "folhas"];

const EIXO: Record<UnidadeComparar, { eixo: Eixo; fator: number }> = {
  g: { eixo: "massa", fator: 1 },
  kg: { eixo: "massa", fator: 1000 },
  ml: { eixo: "volume", fator: 1 },
  l: { eixo: "volume", fator: 1000 },
  m: { eixo: "comprimento", fator: 1 },
  cm: { eixo: "comprimento", fator: 0.01 },
  un: { eixo: "unidade", fator: 1 },
  folhas: { eixo: "folhas", fator: 1 },
};

export const BASE_DO_EIXO: Record<Eixo, string> = {
  massa: "100 g",
  volume: "100 ml",
  comprimento: "m",
  unidade: "un",
  folhas: "folha",
};

// Massa e volume se comparam por 100; metro e unidade, por 1.
const POR_BASE: Record<Eixo, number> = { massa: 100, volume: 100, comprimento: 1, unidade: 1, folhas: 1 };

// Custo por base. Abaixo de R$ 0,10 (metro de papel, folha), duas casas igualariam opções diferentes: mostra quatro.
export const fmtCusto = (valor: number): string =>
  valor < 0.1
    ? valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 4 })
    : fmtBRL(valor);

// Diferença abaixo disto não decide a compra: a tela fala em "diferença pequena" (marca, qualidade, folha, concentração).
export const DIFERENCA_PEQUENA_PCT = 5;

// Unidades no pacote: inteiro de 1 a 999. Vazio vale 1 (sem pacote); qualquer outra coisa é inválida (null).
export function lerPacote(texto: string): number | null {
  const t = texto.trim();
  if (t === "") return 1;
  if (!/^\d{1,3}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= 999 ? n : null;
}

// Abaixo disto a diferença é ruído (centavo de arredondamento), não vantagem.
export const TOLERANCIA_EMPATE_PCT = 0.5;

export interface CustoNormalizado {
  eixo: Eixo;
  valor: number; // reais por 100 g, 100 ml, 1 m ou 1 un. Sem arredondar: arredonde só ao exibir.
}

export function custoNormalizado(e: Embalagem): CustoNormalizado | null {
  const u = EIXO[e.unidade];
  // Os tetos do banco (preço < 1 milhão, tamanho < 10 milhões): um número absurdo não pode virar 0/0.
  const ok = (n: number, teto: number) => Number.isFinite(n) && n > 0 && n < teto;
  const pacote = e.pacote ?? 1;
  if (!u || !ok(e.preco, 1_000_000) || !ok(e.tamanho, 10_000_000) || !Number.isInteger(pacote) || pacote < 1 || pacote > 999) {
    return null;
  }
  const base = e.tamanho * u.fator * pacote;
  return { eixo: u.eixo, valor: (e.preco / base) * POR_BASE[u.eixo] };
}

export type Comparacao =
  | { tipo: "incomparavel"; a: CustoNormalizado; b: CustoNormalizado }
  | { tipo: "empate"; a: CustoNormalizado; b: CustoNormalizado }
  | {
      tipo: "vence";
      vencedor: "a" | "b";
      a: CustoNormalizado;
      b: CustoNormalizado;
      economiaPct: number; // quanto o vencedor é mais barato por base, sobre o mais caro
      pequena: boolean; // abaixo de DIFERENCA_PEQUENA_PCT: a tela não coroa vencedor
      equivalente: number; // quanto a embalagem perdedora custaria no preço do vencedor (centavos)
      economiaReais: number; // preço da perdedora − equivalente (centavos)
    };

const centavos = (n: number) => Math.round(n * 100) / 100;

// null quando falta número válido em alguma das duas. Dimensões diferentes (g × ml × un) são "incomparavel".
export function compararEmbalagens(a: Embalagem, b: Embalagem): Comparacao | null {
  const ca = custoNormalizado(a);
  const cb = custoNormalizado(b);
  if (!ca || !cb) return null;
  if (ca.eixo !== cb.eixo) return { tipo: "incomparavel", a: ca, b: cb };
  const caro = Math.max(ca.valor, cb.valor);
  const barato = Math.min(ca.valor, cb.valor);
  const economiaPct = ((caro - barato) / caro) * 100;
  if (economiaPct < TOLERANCIA_EMPATE_PCT) return { tipo: "empate", a: ca, b: cb };
  const vencedor = ca.valor < cb.valor ? "a" : "b";
  const perdedora = vencedor === "a" ? b : a;
  const equivalente = centavos(perdedora.preco * (barato / caro));
  return {
    tipo: "vence",
    vencedor,
    a: ca,
    b: cb,
    economiaPct,
    pequena: economiaPct < DIFERENCA_PEQUENA_PCT,
    equivalente,
    economiaReais: centavos(perdedora.preco - equivalente),
  };
}

export type Ranking =
  | { tipo: "incompleto" } // menos de duas opções preenchidas
  | { tipo: "incomparavel" }
  | { tipo: "empate"; custos: (CustoNormalizado | null)[] }
  | {
      tipo: "vence";
      custos: (CustoNormalizado | null)[];
      melhor: number; // posição na lista recebida
      segunda: number;
      economiaPct: number; // quanto a melhor é mais barata que a segunda
      pequena: boolean;
      economiaReais: number; // levando `levar` pacotes da melhor, o que se paga a menos pela mesma quantidade
    };

// Várias opções (linha incompleta é ignorada): a mais barata por base contra a segunda. A economia em reais é pela
// quantidade que a pessoa vai levar: `levar` pacotes da melhor, ao custo dela, contra o mesmo tanto da segunda.
export function compararVarias(opcoes: Embalagem[], levar = 1): Ranking {
  const custos = opcoes.map(custoNormalizado);
  const validas = custos.flatMap((c, i) => (c ? [{ c, i }] : []));
  if (validas.length < 2) return { tipo: "incompleto" };
  if (validas.some((v) => v.c.eixo !== validas[0].c.eixo)) return { tipo: "incomparavel" };
  const [a, b] = [...validas].sort((x, y) => x.c.valor - y.c.valor);
  const par = compararEmbalagens(opcoes[a.i], opcoes[b.i]);
  if (par?.tipo !== "vence") return { tipo: "empate", custos };
  const pacotes = Number.isInteger(levar) && levar > 0 ? levar : 1;
  return {
    tipo: "vence",
    custos,
    melhor: a.i,
    segunda: b.i,
    economiaPct: par.economiaPct,
    pequena: par.pequena,
    economiaReais: centavos(pacotes * opcoes[a.i].preco * (b.c.valor / a.c.valor - 1)),
  };
}

// "10%" ou "11,1%": uma casa só quando não é inteiro.
export const fmtPct = (n: number) => `${Number(n.toFixed(1)).toString().replace(".", ",")}%`;

// A folha do bipe pede ao comparador (outro componente, na página) que abra já com a embalagem A preenchida.
export const EVENTO_COMPARAR = "comparar-embalagens";
export interface DetalheComparar {
  tamanho: string;
  unidade: UnidadeComparar;
  preco: string;
  pacote: string; // unidades no pacote, como digitado ("" = 1)
  // Pela ficha do item: abre zerado, só com o item atual, e o preço escolhido volta para a ficha (quem grava é o Salvar).
  zerar?: boolean;
  aoUsar?: (escolha: EmbalagemEscolhida) => void;
}

export interface EmbalagemEscolhida {
  preco: number; // de um pacote
  embalagem: { tamanho: number; unidade: UnidadeEmbalagem; pacote: number } | null;
  doItem: boolean; // veio preenchida da ficha (é a do próprio item), e não uma outra digitada na comparação
}

// A embalagem como o banco a guarda: cm vira metro; folhas não tem unidade no banco e fica sem tamanho.
export function embalagemParaGuardar(e: Embalagem): EmbalagemEscolhida["embalagem"] {
  if (e.unidade === "folhas" || !custoNormalizado(e)) return null;
  const unidade: UnidadeEmbalagem = e.unidade === "cm" ? "m" : e.unidade;
  const tamanho = Math.round((e.unidade === "cm" ? e.tamanho / 100 : e.tamanho) * 1000) / 1000;
  return tamanho >= 0.001 ? { tamanho, unidade, pacote: e.pacote ?? 1 } : null;
}

export const ehUnidade = (u: unknown): u is UnidadeEmbalagem =>
  typeof u === "string" && (UNIDADES as string[]).includes(u);

export type VsUltima = {
  tipo: "menor" | "igual" | "maior";
  pct: number; // quanto o custo de agora está acima (maior) ou abaixo (menor) do da última compra, sobre a última
  atual: CustoNormalizado;
  ultima: CustoNormalizado;
};

// Custo de agora contra o da última compra do MESMO produto, mesmo com tamanho diferente. Compara o preço da unidade
// com o tamanho da unidade: a quantidade comprada nunca entra (3 × 200 g é R$/100 g sobre 200 g). null quando falta
// tamanho ou preço de um dos lados, ou quando as dimensões não batem (g × ml × un): sem base, não se compara.
export function compararComUltima(atual: Embalagem, ultima: Embalagem): VsUltima | null {
  const a = custoNormalizado(atual);
  const u = custoNormalizado(ultima);
  if (!a || !u || a.eixo !== u.eixo) return null;
  const diff = Math.abs(a.valor - u.valor) / Math.max(a.valor, u.valor) * 100;
  if (diff < TOLERANCIA_EMPATE_PCT) return { tipo: "igual", pct: 0, atual: a, ultima: u };
  return {
    tipo: a.valor < u.valor ? "menor" : "maior",
    pct: (Math.abs(a.valor - u.valor) / u.valor) * 100,
    atual: a,
    ultima: u,
  };
}

// Número digitado: "400", "1,5", "1.5". Vazio, negativo, zero ou lixo viram null. "1.000" também: em pt-BR é mil, e
// lido como decimal viraria 1 e inverteria a comparação em silêncio.
export function lerNumero(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(t) || /^\d{1,3}(\.\d{3})+$/.test(t)) return null;
  const n = Number(t);
  return n > 0 && Number.isFinite(n) ? n : null;
}

// 1000 g → "1 kg", 1500 ml → "1,5 L": a quantidade como se fala.
export function medidaLegivel(valor: number, unidade: UnidadeComparar): string {
  const sobe = valor >= 1000 && (unidade === "g" || unidade === "ml");
  const n = sobe ? valor / 1000 : valor;
  const un = sobe ? (unidade === "g" ? "kg" : "L") : unidade === "l" ? "L" : unidade;
  return `${n.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} ${un}`;
}
