// Telas de fluxo (formulário longo: novo/editar lançamento, transferir): sem a barra de baixo, com "Fechar" no cabeçalho.
export function ehTelaDeFluxo(pathname: string): boolean {
  return /^\/lancamentos\/(novo|transferir|[^/]+\/editar)\/?$/.test(pathname);
}

// Mês/ano da URL (?mes=9&ano=2026), ou null se faltar ou não for plausível. Só inteiros: o valor
// vai parar em links, então nada além de dígitos passa.
export function periodoDaUrl(mes: string | null, ano: string | null): { mes: number; ano: number } | null {
  if (!mes || !ano || !/^\d+$/.test(mes) || !/^\d+$/.test(ano)) return null;
  const m = Number(mes);
  const a = Number(ano);
  return m >= 1 && m <= 12 && a >= 2000 && a <= 2100 ? { mes: m, ano: a } : null;
}
