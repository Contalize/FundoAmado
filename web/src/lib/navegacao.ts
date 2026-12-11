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

// Para onde "Salvar" volta depois de editar um lançamento aberto a partir de outra tela (?voltar=). Lista FECHADA de
// destinos do próprio app: nada de URL livre, então não há redirecionamento aberto ("//evil.com", "https:", "\evil"
// e quebras de linha não casam). Query só com mes, ano e aba.
const PAR = "(mes|ano|aba)=[a-z0-9_-]{1,20}";
const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const DESTINO = new RegExp(`^/(dashboard|cartoes|lancamentos/divisao|projetos/${UUID})([?]${PAR}(&${PAR}){0,2})?$`);

export function caminhoDeVolta(bruto: unknown): string | null {
  return typeof bruto === "string" && DESTINO.test(bruto) ? bruto : null;
}

// Filtros do Extrato que vão na URL. O link de cada chip de filtro ativo é o Extrato com todos os outros, menos ele.
export const FILTROS_DO_EXTRATO = ["q", "cartao", "categoria", "tipo", "situacao", "resp"] as const;
export type FiltroDoExtrato = (typeof FILTROS_DO_EXTRATO)[number];

export function hrefDoExtrato(
  mes: number,
  ano: number,
  filtros: Partial<Record<FiltroDoExtrato, string>>,
  sem?: FiltroDoExtrato,
): string {
  const p = new URLSearchParams({ mes: String(mes), ano: String(ano) });
  for (const k of FILTROS_DO_EXTRATO) {
    const v = filtros[k];
    if (v && k !== sem) p.set(k, v);
  }
  return `/lancamentos?${p.toString()}`;
}
