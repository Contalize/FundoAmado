import type { Auditoria } from "@/lib/supabase/types";
import { fmtBRL, fmtDataBR } from "@/lib/format";

const TABELA: Record<string, string> = {
  lancamentos: "lançamento",
  contas: "conta",
  transferencias: "transferência",
  recorrentes: "conta fixa",
  provisoes: "provisão",
  orcamentos: "orçamento",
  projetos: "projeto",
  projeto_etapas: "etapa de projeto",
  projeto_fornecedores: "cotação",
  metas: "meta",
  tarefas: "tarefa",
  categorias: "categoria",
  formas_pagamento: "forma de pagamento",
  household_members: "membro da família",
  acertos: "acerto",
  products_catalog: "produto do catálogo",
  pantry_items: "item da despensa",
  home_inventory: "item da casa",
  chore_schedules: "rotina doméstica",
  couple_events: "evento do casal",
  date_ideas: "ideia de programa",
  wedding_guests: "convidado do casamento",
  cartoes: "cartão",
  receitas_fixas: "receita fixa",
  pets: "pet",
  pet_cuidados: "cuidado do pet",
};

const ACAO: Record<Auditoria["acao"], string> = { INSERT: "Criou", UPDATE: "Alterou", DELETE: "Excluiu" };

const CAMPO: Record<string, string> = {
  valor: "valor",
  descricao: "descrição",
  data: "data",
  data_pagamento: "vencimento",
  status_pagamento: "situação",
  tipo: "tipo",
  categoria_id: "categoria",
  forma_pagamento_id: "forma de pagamento",
  conta_id: "conta",
  projeto_id: "projeto",
  resp_type: "responsável",
  resp_member_id: "responsável",
  split_pct: "divisão",
  fornecedor: "fornecedor",
  obs: "observação",
  parcela_num: "parcela",
  parcela_total: "parcelas",
  anexo_path: "comprovante",
  nome: "nome",
  saldo_inicial: "saldo inicial",
  arquivada: "arquivada",
  conta_origem: "conta de origem",
  conta_destino: "conta de destino",
  titulo: "título",
  status: "situação",
  prazo: "prazo",
  valor_alvo: "valor alvo",
  valor_atual: "valor guardado",
  pct_fisico: "andamento",
  orcado: "orçado",
  orcamento_total: "orçamento",
  ativo: "ativo",
  dia_vencimento: "dia do vencimento",
  pago_por: "quem pagou",
  parte_pct: "parte na divisão",
  name: "nome",
  title: "título",
  quantity: "quantidade",
  min_quantity: "estoque mínimo",
  unit: "unidade",
  last_paid_price: "último preço",
  last_market_name: "último mercado",
  room: "cômodo",
  kind: "tipo",
  price: "preço",
  every_days: "intervalo (dias)",
  assigned_member_id: "responsável",
  next_due_on: "próxima data",
  starts_on: "data",
  done_on: "concluído em",
  invoice_path: "nota fiscal",
  purchased_on: "comprado em",
  warranty_until: "garantia até",
  last_done_on: "última vez feito",
  expires_on: "validade",
  barcode_ean: "código de barras",
  notes: "observação",
  url: "link",
  group_name: "grupo/família",
  side: "origem",
  adults: "adultos",
  children: "crianças",
  dietary_notes: "restrições/mesa",
  meta_id: "meta",
};

// Campos em que o valor não ajuda (é um caminho) ou precisa de tradução.
const SEM_VALOR = new Set(["anexo_path", "invoice_path"]);
const VALOR_RESP: Record<string, string> = { casal: "casal", member: "individual" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// "Excluiu lançamento “Mercado”", "Criou conta “Nubank”".
export function descreverEvento(e: Pick<Auditoria, "tabela" | "acao" | "titulo">): string {
  const tabela = TABELA[e.tabela] ?? e.tabela;
  return `${ACAO[e.acao]} ${tabela}${e.titulo ? ` “${e.titulo}”` : ""}`;
}

// Valor para ler numa linha: referências (uuid) e objetos não dizem nada ao usuário, então ficam de fora.
function valorLegivel(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return "vazio";
  if (typeof v === "boolean") return v ? "sim" : "não";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return UUID.test(v) ? null : v.length > 40 ? `${v.slice(0, 40)}…` : v;
  return null;
}

// "valor: 100 → 120", "conta" (quando o valor é só uma referência). Só para alterações.
export function camposAlterados(e: Pick<Auditoria, "acao" | "antes" | "depois"> & { tabela?: string }): string[] {
  if (e.acao !== "UPDATE" || !e.depois) return [];
  const vistos = new Set<string>();
  const linhas: string[] = [];
  for (const chave of Object.keys(e.depois)) {
    // O local do lançamento é "onde foi" na tela; na cotação de projeto, fornecedor é mesmo o fornecedor.
    const rotulo = (chave === "fornecedor" && e.tabela === "lancamentos" ? "onde foi" : CAMPO[chave]) ?? chave;
    if (vistos.has(rotulo)) continue; // resp_type e resp_member_id viram uma linha só
    vistos.add(rotulo);
    if (SEM_VALOR.has(chave)) {
      linhas.push(rotulo);
      continue;
    }
    const traduz = (v: unknown) => (chave === "resp_type" && typeof v === "string" ? (VALOR_RESP[v] ?? v) : v);
    const de = valorLegivel(traduz(e.antes?.[chave]));
    const para = valorLegivel(traduz(e.depois[chave]));
    linhas.push(de !== null && para !== null ? `${rotulo}: ${de} → ${para}` : rotulo);
  }
  return linhas;
}

// Ao criar ou excluir, o que ajuda a reconhecer o registro: valor e data ("R$ 100,00", "01/10/2026").
export function resumoDoRegistro(e: Pick<Auditoria, "acao" | "antes" | "depois">): string[] {
  if (e.acao === "UPDATE") return [];
  const dados = e.acao === "INSERT" ? e.depois : e.antes;
  const partes: string[] = [];
  if (typeof dados?.valor === "number") partes.push(fmtBRL(dados.valor));
  if (typeof dados?.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dados.data)) partes.push(fmtDataBR(dados.data));
  return partes;
}
