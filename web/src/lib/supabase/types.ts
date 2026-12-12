import type { SecaoCompra } from "@/lib/compras";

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
  // Parte combinada na Divisão (0020); nula = partes iguais. Vem no contexto (getHouseholdContext).
  parte_pct?: number | null;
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
  // Quem pagou (0020): membro da família; só em linha do casal; nulo = sem pagador (fora da divisão).
  pago_por?: string | null;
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
  // Receita fixa que gerou este lançamento (0031); ausente antes da migration.
  receita_fixa_id?: string | null;
  projeto_id: string | null;
  // Cotação que virou este gasto (0021); ausente antes da migration.
  cotacao_id?: string | null;
  // Comprovante no Storage: <família>/<lançamento>/<uuid>.<ext> (migration 0007).
  anexo_path: string | null;
  // Conta de onde saiu/para onde entrou (0008); null = sem conta.
  conta_id: string | null;
  // Cartão de crédito da compra (0028); ausente antes da migration.
  cartao_id?: string | null;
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
  // Quem paga (0020): membro da família; só em fixo do casal; nulo = não definido.
  pago_por?: string | null;
  conta: string | null;
  // Conta de onde sai (0035); ausente antes da migration. O lançamento gerado todo mês herda.
  conta_id?: string | null;
  ativo: boolean;
}

// ── Divisão da casa (0020) ──────────────────────────────────────
export interface Acerto {
  id: string;
  household_id: string;
  de_membro: string;
  para_membro: string;
  valor: number;
  data: string;
  created_by: string;
  created_at: string;
}

// ── Receitas fixas (0031) ───────────────────────────────────────
// Salário e outras entradas mensais; sempre individuais (de quem cadastrou).
export interface ReceitaFixa {
  id: string;
  household_id: string;
  member_id: string;
  descricao: string;
  valor: number;
  dia_recebimento: number;
  categoria_id: string;
  forma_pagamento_id: string;
  ativo: boolean;
  // Último mês ("AAAA-MM") em que o app a lançou.
  ultima_competencia: string | null;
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
  // Início do período (0036): com ele e o prazo, o gasto nesse intervalo sugere o projeto. Ausente antes da migração.
  data_inicio?: string | null;
  status: "Ativo" | "Concluído";
  resp_type: ResponsavelTipo;
  resp_member_id: string | null;
  // Modelo aplicado (0022): casamento, reforma, imovel ou viagem; ausente antes da migration.
  modelo?: string | null;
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
  // Chave no modelo que gerou a etapa (0022); nula = criada à mão.
  modelo_chave?: string | null;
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
  // Etapa do mesmo projeto (0021); ausente antes da migration.
  etapa_id?: string | null;
  created_at: string;
}

// ── Contas e saldos (0008) ──────────────────────────────────────
export type TipoConta = "corrente" | "poupanca" | "carteira" | "investimento";

export interface Conta {
  id: string;
  household_id: string;
  nome: string;
  tipo: TipoConta;
  saldo_inicial: number;
  arquivada: boolean;
  resp_type: ResponsavelTipo;
  resp_member_id: string | null;
  created_by: string;
  created_at: string;
  // Cheque especial (0028); ausentes antes da migration, null = não informado.
  limite_cheque_especial?: number | null;
  dias_sem_juros?: number | null;
}

// ── Cartões de crédito (0028) ───────────────────────────────────
export interface Cartao {
  id: string;
  household_id: string;
  nome: string;
  dia_fechamento: number;
  dia_vencimento: number;
  limite: number | null;
  arquivado: boolean;
  resp_type: ResponsavelTipo;
  resp_member_id: string | null;
  created_by: string;
  created_at: string;
}

export interface Transferencia {
  id: string;
  household_id: string;
  data: string;
  descricao: string;
  valor: number;
  conta_origem: string;
  conta_destino: string;
  created_by: string;
  created_at: string;
}

// ── Registro de auditoria (0010): só leitura, ninguém altera nem apaga ──
export type AcaoAuditoria = "INSERT" | "UPDATE" | "DELETE";

export interface Auditoria {
  id: number;
  em: string;
  household_id: string;
  ator_id: string | null;
  ator_nome: string | null;
  tabela: string;
  registro_id: string | null;
  titulo: string | null;
  acao: AcaoAuditoria;
  resp_type: ResponsavelTipo;
  resp_member_id: string | null;
  // UPDATE: só os campos que mudaram; INSERT: `depois` é a linha; DELETE: `antes` é a linha.
  antes: Record<string, unknown> | null;
  depois: Record<string, unknown> | null;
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
  // Tarefa de acompanhamento gerada pela escolha da cotação (0021); uma por cotação.
  cotacao_id?: string | null;
  // Chave no modelo que gerou a tarefa (0022); nula = criada à mão.
  modelo_chave?: string | null;
  prazo: string | null;
  prioridade: PrioridadeTarefa;
  status: StatusTarefa;
  aguardando_de: string | null;
  concluida_em: string | null;
  created_by: string;
  created_at: string;
}

// ── Lista de compras (0012) ─────────────────────────────────────
export interface ListaCompras {
  id: string;
  household_id: string;
  nome: string;
  created_by: string;
  created_at: string;
  // null = toda a família; array = o criador e esses household_members.id (vazio = só o criador). Migração 0030.
  compartilhada_com: string[] | null;
  // Rotina ou evento, data e orçamento (0039); ausentes antes da migration.
  tipo?: "rotina" | "evento";
  data_evento?: string | null;
  orcamento?: number | null;
}

export interface ItemCompra {
  // Observação livre do item (0039).
  obs?: string | null;
  id: string;
  household_id: string;
  lista_id: string;
  nome: string;
  quantidade: string | null;
  secao: SecaoCompra;
  // Último preço conhecido (0013); ausente antes da migration.
  preco?: number | null;
  ean?: string | null;
  // Tamanho de cada pacote (0033); a quantidade comprada fica em `quantidade`.
  pack_size?: number | string | null;
  pack_unit?: string | null;
  pack_count?: number | null;
  // "Não tinha" / "Depois" nesta ida ao mercado (0038); ausente antes da migration.
  situacao?: "nao_tinha" | "depois" | null;
  comprado_em: string | null;
  arquivado_em: string | null;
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
