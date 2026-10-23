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

// Data e hora em Brasília ("10/10/2026 12:30"), para o registro de auditoria.
export function fmtDataHoraTs(ts: string): string {
  if (!ts) return "";
  const hora = new Date(ts).toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${fmtDataTs(ts)} ${hora}`;
}

// Rótulo curto de mês para gráficos ("out").
export const mesCurto = (mes: number): string => MONTH_NAMES[mes - 1].slice(0, 3).toLowerCase();

// Valor curto para cima de uma barra: 2.643,74 → "2,6 mil"; 292 → "292". Só para leitura rápida;
// o valor exato aparece no resumo e na tabela de apoio.
export function fmtBRLCompacto(valor: number): string {
  const v = Math.abs(valor || 0);
  return v >= 1000 ? `${(v / 1000).toFixed(1).replace(".", ",")} mil` : String(Math.round(v));
}
