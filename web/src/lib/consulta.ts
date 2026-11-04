import type { PostgrestError } from "@supabase/supabase-js";
import type { createClient } from "@/lib/supabase/server";
import type { Conta } from "@/lib/supabase/types";
import { janelaDoHistorico, type LancamentoDeFixo } from "@/lib/fixos";

// Leitura de página: uma falha do banco (tabela/coluna ainda não existe, RLS, rede) não pode
// virar "R$ 0,00" ou "nenhum item" como se fosse dado real. unwrap() quebra a página — o
// error.tsx da rota cuida da mensagem — em vez de mentir pro usuário.
export function unwrap<T>(resultado: { data: T | null; error: PostgrestError | null }): T {
  if (resultado.error) throw new Error(resultado.error.message);
  return resultado.data as T;
}

export type ContaComSaldo = Conta & { saldo: number };
// Linha de contas_com_saldo(): o cliente não é tipado pelo schema, então o tipo vem daqui.
export interface SaldoDeConta {
  conta_id: string;
  saldo: number;
}

// Antes da 0008 a tabela e a função não existem: o PostgREST responde PGRST205 (tabela) ou PGRST202
// (função), e o Postgres direto 42P01 ou 42883. As telas tratam isso como "contas indisponíveis" em vez
// de quebrar; qualquer outra falha continua quebrando (nunca vira "sem contas" por engano).
const AUSENTE_NO_BANCO = new Set(["PGRST205", "PGRST202", "42P01", "42883"]);
export const ausenteNoBanco = (error: PostgrestError | null): boolean =>
  !!error && AUSENTE_NO_BANCO.has(error.code);

// Contas que o usuário enxerga (do casal + as dele), cada uma com o saldo calculado no banco.
export async function carregarContas(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
): Promise<{ disponivel: boolean; contas: ContaComSaldo[] }> {
  const [lista, saldos] = await Promise.all([
    supabase.from("contas").select("*").eq("household_id", householdId).order("nome").returns<Conta[]>(),
    supabase.rpc("contas_com_saldo"),
  ]);
  if (ausenteNoBanco(lista.error) || ausenteNoBanco(saldos.error)) return { disponivel: false, contas: [] };
  const linhasDeSaldo = (unwrap(saldos) as SaldoDeConta[] | null) ?? [];
  const saldoPorConta = new Map(linhasDeSaldo.map((s) => [s.conta_id, Number(s.saldo)]));
  const contas = unwrap(lista).map((c) => ({ ...c, saldo: saldoPorConta.get(c.id) ?? c.saldo_inicial }));
  return { disponivel: true, contas };
}

// Últimos lançamentos dos fixos de `alvos` (cada um na janela de janelaDoHistorico), numa consulta só e só com o
// que valorDoProximo usa. Sem alvo, nem consulta.
export async function historicoDosFixos(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  alvos: { recorrente_id: string | null; data: string }[],
): Promise<{ data: LancamentoDeFixo[] | null; error: PostgrestError | null }> {
  const ids = [...new Set(alvos.map((a) => a.recorrente_id))].filter((id): id is string => !!id);
  if (!ids.length) return { data: [], error: null };
  const datas = alvos.map((a) => a.data).sort();
  return await supabase
    .from("lancamentos")
    .select("recorrente_id, valor, data")
    .eq("household_id", householdId)
    .in("recorrente_id", ids)
    .gte("data", janelaDoHistorico(datas[0]).desde)
    .lt("data", janelaDoHistorico(datas[datas.length - 1]).ate)
    .returns<LancamentoDeFixo[]>();
}

// O banco devolve no máximo ~1000 linhas por consulta e corta o resto em silêncio: para somar
// vários meses (análises) é preciso pedir página por página. `pagina(de, ate)` faz a consulta com
// .range(de, ate). Qualquer falha quebra (nunca devolve só uma parte) e há um teto de páginas.
export async function todasAsLinhas<T>(
  pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>,
  tamanho = 1000,
  maxPaginas = 20,
): Promise<T[]> {
  const todas: T[] = [];
  for (let i = 0; i < maxPaginas; i++) {
    const linhas = unwrap(await pagina(i * tamanho, (i + 1) * tamanho - 1));
    todas.push(...linhas);
    if (linhas.length < tamanho) return todas;
  }
  throw new Error("Linhas demais para somar de uma vez.");
}
