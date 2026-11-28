// Custo por embalagem: compara tamanhos diferentes pelo preço de 100 g, 100 ml ou 1 unidade. Lógica pura, sem banco.
// O tamanho da embalagem NUNCA vai para itens_compra.quantidade (o subtotal multiplicaria o preço por 400).

export type UnidadeEmbalagem = "g" | "kg" | "ml" | "l" | "un";
export type Eixo = "massa" | "volume" | "unidade";

export interface Embalagem {
  preco: number; // preço da embalagem inteira
  tamanho: number; // 400 (g), 1,5 (kg), 12 (un)...
  unidade: UnidadeEmbalagem;
}

export const UNIDADES: UnidadeEmbalagem[] = ["g", "kg", "ml", "l", "un"];

const EIXO: Record<UnidadeEmbalagem, { eixo: Eixo; fator: number }> = {
  g: { eixo: "massa", fator: 1 },
  kg: { eixo: "massa", fator: 1000 },
  ml: { eixo: "volume", fator: 1 },
  l: { eixo: "volume", fator: 1000 },
  un: { eixo: "unidade", fator: 1 },
};

export const BASE_DO_EIXO: Record<Eixo, string> = { massa: "100 g", volume: "100 ml", unidade: "un" };

// Abaixo disto a diferença é ruído (centavo de arredondamento), não vantagem.
export const TOLERANCIA_EMPATE_PCT = 0.5;

export interface CustoNormalizado {
  eixo: Eixo;
  valor: number; // reais por 100 g, 100 ml ou 1 un. Sem arredondar: arredonde só ao exibir.
}

export function custoNormalizado(e: Embalagem): CustoNormalizado | null {
  const u = EIXO[e.unidade];
  const ok = (n: number) => Number.isFinite(n) && n > 0;
  if (!u || !ok(e.preco) || !ok(e.tamanho)) return null;
  const base = e.tamanho * u.fator;
  return { eixo: u.eixo, valor: (e.preco / base) * (u.eixo === "unidade" ? 1 : 100) };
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
    equivalente,
    economiaReais: centavos(perdedora.preco - equivalente),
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
