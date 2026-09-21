// Port de Scripts.html:30-57 (MONTH_NAMES/MONTH_SHORT) e do formatador de
// moeda usado em todo o app original (fmtBRL).
export const MONTH_NAMES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function fmtBRL(valor: number): string {
  return currencyFormatter.format(valor || 0);
}

export function fmtDataBR(isoDate: string): string {
  if (!isoDate) return "";
  const [ano, mes, dia] = isoDate.split("-");
  return `${dia}/${mes}/${ano}`;
}

// Para timestamptz (joined_at, expires_at, concluida_em...): dd/mm/aaaa em Brasília.
// fmtDataBR quebra com timestamp (faz split("-")).
export function fmtDataTs(ts: string): string {
  if (!ts) return "";
  return new Date(ts).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}
