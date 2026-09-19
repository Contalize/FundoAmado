// Intervalo [inicio, fimExclusivo) em ISO date pra filtrar `data` por
// mês/ano — substitui as colunas MES/ANO separadas que o GAS usava
// (Código.gs:1284-1297), já que Postgres lida bem com range de datas.
export function rangeDoMes(mes: number, ano: number) {
  const inicio = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const fimExclusivo =
    mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
  return { inicio, fimExclusivo };
}

export function periodoAtual(): { mes: number; ano: number } {
  const now = new Date();
  return { mes: now.getMonth() + 1, ano: now.getFullYear() };
}
