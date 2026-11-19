// Contas a pagar e a receber: o que está em aberto, agrupado por quando vence. Funções puras; a página só carrega e mostra.
// Regime de caixa: o dia que conta é o de vencimento (`data_pagamento` de quem está "A Pagar"); sem ele, a data do lançamento.
import { somarDias } from "@/lib/periodo";

export type FaixaId = "vencidas" | "hoje" | "7dias" | "30dias";

export interface Faixa<T> {
  id: FaixaId;
  itens: T[];
  total: number; // reais, somado em centavos
}

export const diaDeCaixa = (l: { data: string; data_pagamento: string | null }): string => l.data_pagamento ?? l.data;

// Quatro faixas, sempre nesta ordem (mesmo vazias): vencidas (antes de hoje), hoje, de amanhã a 7 dias, de 8 a 30 dias.
// Depois de 30 dias não entra: é projeção, não conta a pagar. Dentro de cada faixa, do dia mais antigo para o mais novo.
export function agruparPorFaixa<T>(
  itens: T[],
  hoje: string,
  dia: (item: T) => string,
  valor: (item: T) => number,
): Faixa<T>[] {
  const em7 = somarDias(hoje, 7);
  const em30 = somarDias(hoje, 30);
  const faixas: Faixa<T>[] = (["vencidas", "hoje", "7dias", "30dias"] as const).map((id) => ({ id, itens: [], total: 0 }));
  const centavos = [0, 0, 0, 0];
  for (const item of [...itens].sort((a, b) => dia(a).localeCompare(dia(b)))) {
    const d = dia(item);
    const i = d < hoje ? 0 : d === hoje ? 1 : d <= em7 ? 2 : d <= em30 ? 3 : -1;
    if (i < 0) continue;
    faixas[i].itens.push(item);
    centavos[i] += Math.round(valor(item) * 100);
  }
  faixas.forEach((f, i) => (f.total = centavos[i] / 100));
  return faixas;
}

// ── Fluxo de caixa projetado ─────────────────────────────────────────────────────────────────────────────
// Parte do saldo de hoje e anda dia a dia pelo que ainda vai entrar e sair. Só movimenta dinheiro de verdade: a compra
// no cartão não entra (entra a fatura, no vencimento) e a transferência entre contas também não (soma zero).
import { vencimentoDoFixo } from "@/lib/fixos";

export interface MovimentoPrevisto {
  dia: string; // dia de caixa (vencimento); antes de hoje conta como hoje: atraso é dinheiro que ainda vai sair
  valor: number; // positivo entra, negativo sai
  rotulo: string;
  origem: "lancamento" | "fatura" | "fixo" | "receita" | "provisao";
}

export interface DiaDoFluxo {
  dia: string;
  entradas: number;
  saidas: number; // positivo
  acumulado: number; // o que entrou menos o que saiu, de hoje até o fim deste dia
  saldo: number | null; // saldo no fim do dia; null sem saldo de partida (nenhuma conta cadastrada)
  itens: MovimentoPrevisto[];
}

// Só os dias com movimento (o saldo só muda neles), de hoje até hoje + `dias`. Centavos inteiros: a soma de vários valores
// não pode virar -0,00000001 e disparar um "saldo negativo" falso.
export function fluxoProjetado(
  movimentos: MovimentoPrevisto[],
  saldoHoje: number | null,
  hoje: string,
  dias: number,
): DiaDoFluxo[] {
  const ate = somarDias(hoje, dias);
  const porDia = new Map<string, MovimentoPrevisto[]>();
  for (const m of movimentos) {
    const dia = m.dia < hoje ? hoje : m.dia;
    if (dia > ate) continue;
    porDia.set(dia, [...(porDia.get(dia) ?? []), { ...m, dia }]);
  }
  let acumulado = 0;
  return [...porDia.keys()].sort().map((dia) => {
    const itens = porDia.get(dia) ?? [];
    let entradas = 0;
    let saidas = 0;
    for (const m of itens) {
      const c = Math.round(m.valor * 100);
      if (c > 0) entradas += c;
      else saidas -= c;
    }
    acumulado += entradas - saidas;
    return {
      dia,
      entradas: entradas / 100,
      saidas: saidas / 100,
      acumulado: acumulado / 100,
      saldo: saldoHoje === null ? null : (Math.round(saldoHoje * 100) + acumulado) / 100,
      itens,
    };
  });
}

// O primeiro dia em que o saldo termina abaixo de zero ("o dinheiro vai faltar em ..."). Sem saldo de partida, não há como dizer.
export const primeiroDiaNegativo = (fluxo: DiaDoFluxo[]): DiaDoFluxo | undefined =>
  fluxo.find((d) => d.saldo !== null && d.saldo < 0);

// Fixos do mês de hoje até `ate` que ainda não viraram lançamento (o app só lança 7 dias antes). `ignorar` diz se o fixo
// já está coberto ou foi pulado naquele mês (competência "YYYY-MM"). O deste mês que já venceu sem lançamento entra
// também: é dinheiro que ainda vai sair (ou entrar), e fluxoProjetado o põe em "hoje", como a tela diz. `entrada`: são
// receitas fixas (o valor entra em vez de sair).
export function fixosPrevistos(
  fixos: { id: string; descricao: string; valor: number; dia_vencimento: number }[],
  ignorar: (fixoId: string, competencia: string) => boolean,
  hoje: string,
  ate: string,
  entrada = false,
): MovimentoPrevisto[] {
  const saida: MovimentoPrevisto[] = [];
  let [ano, mes] = hoje.split("-").map(Number);
  const [anoFim, mesFim] = ate.split("-").map(Number);
  while (ano < anoFim || (ano === anoFim && mes <= mesFim)) {
    const competencia = `${ano}-${String(mes).padStart(2, "0")}`;
    for (const f of fixos) {
      const venc = vencimentoDoFixo(f.dia_vencimento, mes, ano);
      if (venc > ate || ignorar(f.id, competencia)) continue;
      saida.push({ dia: venc, valor: entrada ? f.valor : -f.valor, rotulo: f.descricao, origem: entrada ? "receita" : "fixo" });
    }
    if (++mes > 12) {
      mes = 1;
      ano++;
    }
  }
  return saida;
}
