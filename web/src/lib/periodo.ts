// Intervalo [inicio, fimExclusivo) em ISO date pra filtrar `data` por
// mês/ano — substitui as colunas MES/ANO separadas que o GAS usava
// (Código.gs:1284-1297), já que Postgres lida bem com range de datas.
export function rangeDoMes(mes: number, ano: number) {
  const inicio = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const fimExclusivo =
    mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
  return { inicio, fimExclusivo };
}

// Hoje (YYYY-MM-DD) em Brasília. toISOString() é UTC e getMonth() usa o fuso do
// servidor: às 21h daqui (ou no último dia do mês) virariam o dia/mês seguinte.
export function hojeSP(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

export function periodoAtual(): { mes: number; ano: number } {
  const [ano, mes] = hojeSP().split("-").map(Number);
  return { mes, ano };
}
