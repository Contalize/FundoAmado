import type { PrioridadeTarefa, Projeto, ProjetoEtapa, StatusTarefa, Tarefa } from "@/lib/supabase/types";

// Alta primeiro: é a ordem do select e o desempate de porPrazoEPrioridade.
export const PRIORIDADES: readonly PrioridadeTarefa[] = ["Alta", "Média", "Baixa"];

// Status de tarefa aberta: ordem dos grupos na tela e opções do select de edição.
export const STATUS_ABERTOS: readonly StatusTarefa[] = ["Em andamento", "Aguardando", "Pendente"];

// O que mudarStatus aceita (Aguardando só entra pela edição, junto do "aguardando de").
export const STATUS_MUDAVEIS: readonly StatusTarefa[] = ["Pendente", "Em andamento", "Concluída"];

// Só o que os selects de vínculo e o cartão precisam de projeto e etapa.
export type ProjetoOpcao = Pick<Projeto, "id" | "nome" | "icone" | "status">;
export type EtapaOpcao = Pick<ProjetoEtapa, "id" | "projeto_id" | "nome">;

// Prazo crescente (sem prazo por último); empate: Alta > Média > Baixa.
export function porPrazoEPrioridade(
  a: Pick<Tarefa, "prazo" | "prioridade">,
  b: Pick<Tarefa, "prazo" | "prioridade">,
): number {
  const pa = a.prazo ?? "9999-12-31";
  const pb = b.prazo ?? "9999-12-31";
  if (pa !== pb) return pa < pb ? -1 : 1;
  return PRIORIDADES.indexOf(a.prioridade) - PRIORIDADES.indexOf(b.prioridade);
}
