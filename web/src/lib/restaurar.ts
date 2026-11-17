import { ehUuid } from "@/lib/form";

// Janela do "Desfazer exclusão": o aviso dura segundos; passar disso, um POST forjado não reabre exclusão antiga.
export const JANELA_RESTAURAR_MS = 2 * 60 * 1000;

// Colunas de `lancamentos` que a restauração devolve, copiadas do que a auditoria (0010) guardou no DELETE. Lista
// FECHADA: fora dela ficam o autor (vira quem desfaz, o banco exige), as datas de criação e o comprovante (o arquivo foi
// apagado do Storage antes da linha, então o caminho apontaria para o nada).
const COLUNAS = [
  "id",
  "household_id",
  "data",
  "descricao",
  "categoria_id",
  "forma_pagamento_id",
  "tipo",
  "resp_type",
  "resp_member_id",
  "split_pct",
  "pago_por",
  "valor",
  "conta",
  "obs",
  "fornecedor",
  "data_pagamento",
  "status_pagamento",
  "parcela_grupo_id",
  "parcela_num",
  "parcela_total",
  "recorrente_id",
  "receita_fixa_id", // 0031: sem ela o salário restaurado perderia o vínculo com a receita fixa
  "projeto_id",
  "cotacao_id",
  "conta_id",
  "cartao_id", // 0028: sem ela a compra restaurada sairia da fatura (o gatilho confere o cartão de novo)
  "import_chave",
  "import_id",
] as const;

// resp_type é obrigatória por privacidade: sem ele o banco usaria o padrão e um gasto individual poderia voltar como do casal.
const OBRIGATORIAS = [
  "id",
  "household_id",
  "data",
  "descricao",
  "categoria_id",
  "forma_pagamento_id",
  "tipo",
  "resp_type",
  "valor",
  "status_pagamento",
];

// A auditoria grava texto cortado em 300 caracteres. Texto com esse tamanho pode ter perdido o fim: não se restaura
// uma linha possivelmente truncada (pior que não restaurar).
const LIMITE_TEXTO = 300;

// Só o autor restaura: o banco exige que quem insere seja o autor (0017), então restaurar a linha de outra pessoa a passaria
// para o nome de quem desfaz, e a regra "só o autor torna individual" ficaria contornável.
export function montarRestauracao(antes: unknown, userId: string): Record<string, unknown> | null {
  if (typeof antes !== "object" || antes === null || Array.isArray(antes)) return null;
  const origem = antes as Record<string, unknown>;
  if (OBRIGATORIAS.some((c) => origem[c] === undefined || origem[c] === null)) return null;
  if (!ehUuid(origem.id)) return null;
  if (origem.created_by !== userId) return null;
  // Individual precisa do dono: sem ele a linha voltaria sem ninguém que a enxergue (ou com o dono errado).
  if (origem.resp_type === "member" && !ehUuid(origem.resp_member_id)) return null;
  const linha: Record<string, unknown> = {};
  for (const coluna of COLUNAS) {
    const valor = origem[coluna];
    if (valor === undefined) continue;
    if (typeof valor === "string" && valor.length >= LIMITE_TEXTO) return null;
    linha[coluna] = valor;
  }
  linha.created_by = userId; // o mesmo autor de antes
  return linha;
}
