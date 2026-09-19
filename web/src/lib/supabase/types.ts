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
  created_by: string;
  created_at: string;
  updated_at: string;
}
