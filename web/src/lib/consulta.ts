import type { PostgrestError } from "@supabase/supabase-js";
import type { createClient } from "@/lib/supabase/server";
import type { Cartao, Conta } from "@/lib/supabase/types";
import { janelaDoHistorico, type LancamentoDeFixo } from "@/lib/fixos";
import { diasNoVermelhoNoMes } from "@/lib/contas";

// Leitura de página: uma falha do banco (tabela/coluna ainda não existe, RLS, rede) não pode
// virar "R$ 0,00" ou "nenhum item" como se fosse dado real. unwrap() quebra a página — o
// error.tsx da rota cuida da mensagem — em vez de mentir pro usuário.
export function unwrap<T>(resultado: { data: T | null; error: PostgrestError | null }): T {
  if (resultado.error) throw new Error(resultado.error.message);
  return resultado.data as T;
}

// Preço e nome de itens vêm do histórico (sugestões, último preço pago): só o das listas da família inteira. O de uma
// lista restrita (0030) não pode aparecer, já preenchido, num item que outras pessoas veem.
export async function listasDaFamilia(supabase: Awaited<ReturnType<typeof createClient>>, householdId: string): Promise<string[]> {
  const { data } = await supabase
    .from("listas_compras")
    .select("id")
    .eq("household_id", householdId)
    .is("compartilhada_com", null)
    .returns<{ id: string }[]>();
  return (data ?? []).map((l) => l.id);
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

export interface FaturaProxima {
  cartaoId: string;
  cartao: string;
  vencimento: string;
  total: number;
}

// Início (0028): faturas de cartão que vencem até `ate` (as atrasadas também), uma linha por cartão e vencimento, e os
// ids das compras delas, que saem da lista de vencimentos (paga-se a fatura, não cada compra). É auxiliar: antes da
// 0028, ou com qualquer falha, volta vazio e as compras seguem na lista como antes.
export async function faturasAteData(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  ate: string,
): Promise<{ faturas: FaturaProxima[]; idsDeCartao: Set<string> }> {
  type Compra = { id: string; valor: number; data_pagamento: string; cartao_id: string };
  // Todas as páginas: com mais de 1000 compras em aberto, o corte calado do banco sumiria com parte da fatura.
  const [compras, cartoes] = await Promise.all([
    todasAsLinhas<Compra>((de, ateLinha) =>
      supabase
        .from("lancamentos")
        .select("id, valor, data_pagamento, cartao_id")
        .eq("household_id", householdId)
        .not("cartao_id", "is", null)
        .eq("status_pagamento", "A Pagar")
        .lte("data_pagamento", ate)
        .order("id")
        .range(de, ateLinha)
        .returns<Compra[]>(),
    ).catch(() => null),
    supabase.from("cartoes").select("id, nome").eq("household_id", householdId).returns<{ id: string; nome: string }[]>(),
  ]);
  if (!compras || cartoes.error || !cartoes.data) return { faturas: [], idsDeCartao: new Set() };
  const nomes = new Map(cartoes.data.map((c) => [c.id, c.nome]));
  const porFatura = new Map<string, FaturaProxima & { centavos: number }>();
  for (const c of compras) {
    // Compra da família no cartão pessoal do outro: a fatura é dele, que a paga. Sai da lista, sem virar linha aqui.
    const nome = nomes.get(c.cartao_id);
    if (nome === undefined) continue;
    const chave = `${c.cartao_id}|${c.data_pagamento}`;
    const f = porFatura.get(chave) ?? {
      cartaoId: c.cartao_id,
      cartao: nome,
      vencimento: c.data_pagamento,
      total: 0,
      centavos: 0,
    };
    f.centavos += Math.round(Number(c.valor) * 100);
    porFatura.set(chave, f);
  }
  const faturas = [...porFatura.values()]
    .map(({ centavos, ...f }) => ({ ...f, total: centavos / 100 }))
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  return { faturas, idsDeCartao: new Set(compras.map((c) => c.id)) };
}

// Início: dias deste mês em que cada conta negativa terminou o dia no vermelho (aviso do cheque especial). Lê só os
// movimentos do mês dessas contas. Auxiliar: com falha, volta vazio e o aviso sai sem a contagem de dias.
export async function diasNoVermelhoPorConta(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  contas: ContaComSaldo[],
  hoje: string,
): Promise<Map<string, number>> {
  const negativas = contas.filter((c) => c.saldo < 0);
  if (!negativas.length) return new Map();
  const ids = negativas.map((c) => c.id);
  const inicio = `${hoje.slice(0, 8)}01`;
  const [lancs, transf] = await Promise.all([
    supabase
      .from("lancamentos")
      .select("conta_id, tipo, valor, data, data_pagamento")
      .eq("household_id", householdId)
      .in("conta_id", ids)
      .eq("status_pagamento", "Pago")
      .or(`data_pagamento.gte.${inicio},data.gte.${inicio}`)
      .returns<{ conta_id: string; tipo: string; valor: number; data: string; data_pagamento: string | null }[]>(),
    supabase
      .from("transferencias")
      .select("conta_origem, conta_destino, valor, data")
      .eq("household_id", householdId)
      .or(`conta_origem.in.(${ids.join(",")}),conta_destino.in.(${ids.join(",")})`)
      .gte("data", inicio)
      .returns<{ conta_origem: string; conta_destino: string; valor: number; data: string }[]>(),
  ]);
  if (lancs.error || transf.error) return new Map();
  const movimentos = new Map<string, { data: string; valor: number }[]>(ids.map((id) => [id, []]));
  for (const l of lancs.data ?? []) {
    movimentos.get(l.conta_id)?.push({ data: l.data_pagamento ?? l.data, valor: (l.tipo === "Receita" ? 1 : -1) * Number(l.valor) });
  }
  for (const t of transf.data ?? []) {
    movimentos.get(t.conta_origem)?.push({ data: t.data, valor: -Number(t.valor) });
    movimentos.get(t.conta_destino)?.push({ data: t.data, valor: Number(t.valor) });
  }
  return new Map(negativas.map((c) => [c.id, diasNoVermelhoNoMes(c.saldo, movimentos.get(c.id) ?? [], hoje)]));
}

// Cartões que o usuário enxerga (da família + os dele). Antes da 0028 a tabela não existe: indisponível, e o app segue
// como antes (Crédito sem cartão).
export async function carregarCartoes(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
): Promise<{ disponivel: boolean; cartoes: Cartao[] }> {
  const r = await supabase.from("cartoes").select("*").eq("household_id", householdId).order("nome").returns<Cartao[]>();
  if (ausenteNoBanco(r.error)) return { disponivel: false, cartoes: [] };
  return { disponivel: true, cartoes: unwrap(r).map((c) => ({ ...c, limite: c.limite === null ? null : Number(c.limite) })) };
}

// Últimos lançamentos dos fixos de `alvos` (cada um na janela de janelaDoHistorico), só com o que valorDoProximo usa,
// em todas as páginas (o banco corta em 1000 linhas sem avisar). Sem alvo, nem consulta.
export async function historicoDosFixos(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  alvos: { recorrente_id: string | null; data: string }[],
): Promise<{ data: LancamentoDeFixo[] | null; error: { code: string; message: string } | null }> {
  const ids = [...new Set(alvos.map((a) => a.recorrente_id))].filter((id): id is string => !!id);
  if (!ids.length) return { data: [], error: null };
  const datas = alvos.map((a) => a.data).sort();
  try {
    const data = await todasAsLinhas<LancamentoDeFixo>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("recorrente_id, valor, data")
        .eq("household_id", householdId)
        .in("recorrente_id", ids)
        .gte("data", janelaDoHistorico(datas[0]).desde)
        .lt("data", janelaDoHistorico(datas[datas.length - 1]).ate)
        .order("id")
        .range(de, ate)
        .returns<LancamentoDeFixo[]>(),
    );
    return { data, error: null };
  } catch (e) {
    return { data: null, error: { code: "", message: e instanceof Error ? e.message : String(e) } };
  }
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
