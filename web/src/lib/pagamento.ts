import { ehUuid } from "@/lib/form";

// O que "Marcar pago" sobrescreve em cada lançamento, devolvido ao cliente para o "Desfazer" poder restaurar.
export interface PagamentoAnterior {
  id: string;
  data_pagamento: string | null;
  pago_por: string | null;
}

const MAX_DESFAZER = 500; // o mesmo teto de marcarVariosComoPagos

function dataReal(valor: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  // 2000–2100: a mesma faixa que o banco aceita em data_pagamento (migration 0018).
  return +m[1] >= 2000 && +m[1] <= 2100 && d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

// O POST do "Desfazer" pode trazer qualquer coisa: só passa lista de até 500 itens com uuid, data real (ou nula)
// e pagador que seja membro da família (ou nulo). Devolve null se algo estiver fora disso.
export function lerAnteriores(entrada: unknown, idsMembros: string[]): PagamentoAnterior[] | null {
  if (!Array.isArray(entrada) || entrada.length === 0 || entrada.length > MAX_DESFAZER) return null;
  const lista: PagamentoAnterior[] = [];
  for (const item of entrada) {
    if (typeof item !== "object" || item === null) return null;
    const { id, data_pagamento, pago_por } = item as Record<string, unknown>;
    if (!ehUuid(id)) return null;
    if (data_pagamento !== null && !(typeof data_pagamento === "string" && dataReal(data_pagamento))) return null;
    if (pago_por !== null && !(typeof pago_por === "string" && idsMembros.includes(pago_por))) return null;
    lista.push({ id, data_pagamento, pago_por });
  }
  return lista;
}
