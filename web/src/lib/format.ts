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
