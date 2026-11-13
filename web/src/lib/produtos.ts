// Produto pelo código de barras (EAN). Decisão de 13/11/2026: a busca fica só no que a família já tem (catálogo e
// itens já bipados); nenhum código sai do app. Na 1ª vez a pessoa dá o nome, e dali em diante o app reconhece.

import { fmtBRL } from "@/lib/format";

export interface Produto {
  ean: string;
  nome: string;
  marca: string | null;
  categoria: string | null;
  imagemUrl: string | null;
  unidade: string | null;
  ultimoPreco?: number | null;
}

// Um preço pago, do item já comprado (itens_compra): o histórico não é tabela, são as compras passadas.
export interface PrecoPago {
  preco: number;
  data: string; // AAAA-MM-DD
}

export const normalizarEan = (bruto: string): string | null => {
  const ean = bruto.replace(/\D/g, "");
  return /^\d{8,14}$/.test(ean) ? ean : null;
};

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
