// Cartão de crédito e faturas (docs/PLANO_C1_CARTOES.md). A fatura não é tabela: é a soma das compras "A Pagar" de um
// cartão com o mesmo vencimento. Datas em texto "AAAA-MM-DD", sem fuso.

const pad = (n: number) => String(n).padStart(2, "0");
const ultimoDia = (ano: number, mes: number) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();

// O dia pedido do mês (mes pode passar de 12 ou ficar abaixo de 1), ou o último dia quando o mês é mais curto:
// vencimento dia 31 cai em 28 ou 29 de fevereiro.
function diaNoMes(ano: number, mes: number, dia: number): string {
  const a = ano + Math.floor((mes - 1) / 12);
  const m = ((((mes - 1) % 12) + 12) % 12) + 1;
  return `${a}-${pad(m)}-${pad(Math.min(dia, ultimoDia(a, m)))}`;
}

export const diaValido = (n: number): boolean => Number.isInteger(n) && n >= 1 && n <= 31;

// Vencimento da fatura em que cai uma compra. A compra feita no próprio dia do fechamento já vai para a fatura seguinte
// (é o "melhor dia de compra" que os bancos anunciam). A fatura que fecha no mês M vence no mesmo mês quando o
// vencimento vem depois do fechamento (fecha 3, vence 10) e no mês seguinte quando vem antes (fecha 25, vence 5).
export function vencimentoDaCompra(dataCompra: string, diaFechamento: number, diaVencimento: number): string {
  const [ano, mes, dia] = dataCompra.split("-").map(Number);
  const mesQueFecha = dia < Math.min(diaFechamento, ultimoDia(ano, mes)) ? mes : mes + 1;
  return diaNoMes(ano, diaVencimento > diaFechamento ? mesQueFecha : mesQueFecha + 1, diaVencimento);
}

// Faturas que a pessoa pode escolher no lançamento: a anterior, a sugerida pelo fechamento (no meio) e a seguinte. O
// vencimento é sempre o mesmo dia do cartão; escolher outra serve quando o banco lançou a compra em outra fatura.
export function faturasPossiveis(dataCompra: string, diaFechamento: number, diaVencimento: number): string[] {
  const [ano, mes] = vencimentoDaCompra(dataCompra, diaFechamento, diaVencimento).split("-").map(Number);
  return [-1, 0, 1].map((k) => diaNoMes(ano, mes + k, diaVencimento));
}

// Vencimento de cada parcela: a 1ª na fatura da compra, as demais nas faturas dos meses seguintes. Sempre a partir do
// dia de vencimento do cartão, não da parcela anterior: vence dia 31 → 28/02 e depois 31/03, não 28/03 (senão a parcela
// cairia numa "fatura" separada das compras de março).
export function vencimentosDasParcelas(primeiro: string, parcelas: number, diaVencimento: number): string[] {
  const [ano, mes] = primeiro.split("-").map(Number);
  return Array.from({ length: parcelas }, (_, k) => diaNoMes(ano, mes + k, diaVencimento));
}

// Dia em que fecha a fatura que vence em `vencimento`: depois dele, nada mais entra nela.
export function fechamentoDaFatura(vencimento: string, diaFechamento: number, diaVencimento: number): string {
  const [ano, mes] = vencimento.split("-").map(Number);
  return diaNoMes(ano, diaVencimento > diaFechamento ? mes : mes - 1, diaFechamento);
}

const centavos = (v: number) => Math.round(v * 100);

export interface Fatura<T> {
  vencimento: string;
  total: number;
  itens: T[];
}

// Faturas a pagar de um cartão: as compras "A Pagar" agrupadas pelo vencimento, da que vence antes para a última.
export function faturasAPagar<T extends { valor: number; data_pagamento: string }>(compras: T[]): Fatura<T>[] {
  const mapa = new Map<string, T[]>();
  for (const c of compras) mapa.set(c.data_pagamento, [...(mapa.get(c.data_pagamento) ?? []), c]);
  return [...mapa.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([vencimento, itens]) => ({
      vencimento,
      total: itens.reduce((s, c) => s + centavos(c.valor), 0) / 100,
      itens,
    }));
}

// O banco segura no limite a compra inteira (todas as parcelas que faltam) até cada parcela ser paga.
export function limiteDisponivel(limite: number | null, emAberto: number): number | null {
  return limite === null ? null : (centavos(limite) - centavos(emAberto)) / 100;
}

export type SituacaoFatura = "aberta" | "fechada" | "atrasada";

// Aberta: ainda recebe compras. Fechada: o valor não muda mais, falta pagar. Atrasada: passou do vencimento.
export function situacaoDaFatura(vencimento: string, fechamento: string, hoje: string): SituacaoFatura {
  if (hoje > vencimento) return "atrasada";
  return hoje >= fechamento ? "fechada" : "aberta";
}
