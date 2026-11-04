import type { Lancamento, Projeto, ProjetoEtapa } from "./supabase/types";

export interface GastoProjeto {
  pago: number;
  aPagar: number;
  total: number; // pago + a pagar
}

export const SEM_GASTO: GastoProjeto = { pago: 0, aPagar: 0, total: 0 };

// Gasto de cada projeto = despesas ligadas a ele (calculado, nunca gravado), separado em pago e a pagar: o
// "a pagar" já está comprometido, mas ainda não saiu. Receita ligada (ex.: reembolso) não entra nem abate.
// Soma arredondada a centavos para "faltam R$ 0,00" não virar "R$ 0,00 acima" por erro de ponto flutuante.
export function gastoPorProjeto(
  linhas: Pick<Lancamento, "projeto_id" | "tipo" | "valor" | "status_pagamento">[],
): Map<string, GastoProjeto> {
  const mapa = new Map<string, GastoProjeto>();
  const somar = (a: number, b: number) => Math.round((a + b) * 100) / 100;
  for (const l of linhas) {
    if (!l.projeto_id || l.tipo !== "Despesa") continue;
    const g = mapa.get(l.projeto_id) ?? { ...SEM_GASTO };
    if (l.status_pagamento === "Pago") g.pago = somar(g.pago, l.valor);
    else g.aPagar = somar(g.aPagar, l.valor);
    g.total = somar(g.pago, g.aPagar);
    mapa.set(l.projeto_id, g);
  }
  return mapa;
}

// Próxima etapa de cada projeto: a não concluída (menos de 100%) de prazo mais cedo. Etapa sem prazo só
// aparece se nenhuma outra tiver prazo; empate fica com a primeira da lista (venha ela na ordem de criação).
export function proximaEtapaPorProjeto<T extends Pick<ProjetoEtapa, "projeto_id" | "pct_fisico" | "prazo">>(
  etapas: T[],
): Map<string, T> {
  const mapa = new Map<string, T>();
  for (const e of etapas) {
    if (e.pct_fisico >= 100) continue;
    const atual = mapa.get(e.projeto_id);
    if (!atual || (e.prazo && (!atual.prazo || e.prazo < atual.prazo))) mapa.set(e.projeto_id, e);
  }
  return mapa;
}

// Prazo que passou só pesa em projeto ativo; concluído não tem mais prazo a cumprir.
export const prazoPassou = (p: Pick<Projeto, "status" | "data_limite">, hoje: string): boolean =>
  p.status === "Ativo" && !!p.data_limite && p.data_limite < hoje;

// Confirmação de excluir: diz qual projeto e o que vai junto (etapas e cotações saem em cascata) e o que fica.
export function avisoExclusao(nome: string, qtd: { etapas: number; cotacoes: number; lancamentos: number }): string {
  const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;
  const vaoJunto = [
    qtd.etapas > 0 && n(qtd.etapas, "etapa", "etapas"),
    qtd.cotacoes > 0 && n(qtd.cotacoes, "cotação", "cotações"),
  ].filter(Boolean);
  const ficam =
    qtd.lancamentos > 0
      ? `${n(qtd.lancamentos, "lançamento ligado", "lançamentos ligados")} e as metas do projeto`
      : "Lançamentos e metas ligados";
  return [
    `Excluir o projeto "${nome}"?`,
    vaoJunto.length > 0 && `Vão junto ${vaoJunto.join(" e ")}.`,
    `${ficam} continuam, só sem o vínculo.`,
  ]
    .filter(Boolean)
    .join(" ");
}
