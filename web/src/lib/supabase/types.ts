export type ResponsavelTipo = "member" | "casal";
export type TipoLancamento = "Despesa" | "Receita";
export type StatusPagamento = "Pago" | "A Pagar";

export interface Profile {
  id: string;
  display_name: string;
}

export interface HouseholdMember {
  id: string;
  household_id: string;
  user_id: string;
  role: "owner" | "member";
  joined_at: string;
  profiles: Profile | null;
}

export interface Categoria {
  id: string;
  household_id: string;
  nome: string;
  nivel1: string;
  nivel2: string;
}

export interface FormaPagamento {
  id: string;
  household_id: string;
  nome: string;
}

export interface Lancamento {
  id: string;
  household_id: string;
  data: string;
  descricao: string;
  categoria_id: string;
  forma_pagamento_id: string;
  tipo: TipoLancamento;
  resp_type: ResponsavelTipo;
  resp_member_id: string | null;
  split_pct: number | null;
  valor: number;
  conta: string | null;
  obs: string | null;
  fornecedor: string | null;
  data_pagamento: string | null;
  status_pagamento: StatusPagamento;
  parcela_grupo_id: string | null;
  parcela_num: number | null;
  parcela_total: number | null;
  recorrente_id: string | null;
  projeto_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface Orcamento {
  id: string;
  household_id: string;
  categoria_id: string;
  valor: number;
}

export interface Recorrente {
  id: string;
  household_id: string;
  descricao: string;
  categoria_id: string;
  forma_pagamento_id: string;
  valor: number;
  dia_vencimento: number;
  resp_type: ResponsavelTipo;
  resp_member_id: string | null;
  split_pct: number | null;
  conta: string | null;
  ativo: boolean;
}

export interface Provisao {
  id: string;
  household_id: string;
  descricao: string;
  valor: number;
  data_prevista: string;
  categoria_id: string | null;
  resp_type: ResponsavelTipo;
  resp_member_id: string | null;
  split_pct: number | null;
  status: "Pendente" | "Pago";
  obs: string | null;
}

// ── Projetos (0004) ─────────────────────────────────────────────
export interface Projeto {
  id: string;
  household_id: string;
  nome: string;
  icone: string;
  orcamento_total: number;
  data_limite: string | null;
  status: "Ativo" | "Concluído";
  resp_type: ResponsavelTipo;
  resp_member_id: string | null;
  created_by: string;
  created_at: string;
}

export interface ProjetoEtapa {
  id: string;
  household_id: string;
  projeto_id: string;
  nome: string;
  orcado: number;
  pct_fisico: number;
  prazo: string | null;
  created_at: string;
}

export type StatusFornecedor = "Pendente" | "Aprovada" | "Recusada";

export interface ProjetoFornecedor {
  id: string;
  household_id: string;
  projeto_id: string;
  item: string;
  fornecedor: string;
  valor: number;
  status: StatusFornecedor;
  created_at: string;
}

export interface Meta {
  id: string;
  household_id: string;
  projeto_id: string | null;
  titulo: string;
  icone: string;
  valor_alvo: number;
  valor_atual: number;
  data_alvo: string | null;
  resp_type: ResponsavelTipo;
  resp_member_id: string | null;
  created_by: string;
  created_at: string;
}

// ── Tarefas (0005) ──────────────────────────────────────────────
export type StatusTarefa = "Pendente" | "Em andamento" | "Aguardando" | "Concluída";
export type PrioridadeTarefa = "Baixa" | "Média" | "Alta";

export interface Tarefa {
  id: string;
  household_id: string;
  titulo: string;
  descricao: string | null;
  resp_type: ResponsavelTipo;
  resp_member_id: string | null;
  atribuido_a: string | null;
  projeto_id: string | null;
  etapa_id: string | null;
  prazo: string | null;
  prioridade: PrioridadeTarefa;
  status: StatusTarefa;
  aguardando_de: string | null;
  concluida_em: string | null;
  created_by: string;
  created_at: string;
}

// ── Convites (0001/0006) ────────────────────────────────────────
export interface HouseholdInvite {
  id: string;
  household_id: string;
  code: string;
  created_by: string;
  expires_at: string;
  used_by: string | null;
  used_at: string | null;
  created_at: string;
}
