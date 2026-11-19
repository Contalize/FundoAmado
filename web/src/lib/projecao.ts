// O motor do "Sobra do mês" e do "Já comprometido" (MOTOR_E_PSICOLOGIA.md R4 e R6). Funções puras: quem
// consulta o banco (dashboard) só passa os números. Tudo por competência (a `data` do lançamento), em
// centavos exatos (R7).
import type { StatusPagamento } from "@/lib/supabase/types";
import { fixosJaCobertos } from "@/lib/fixos";
import { diasRestantesNoMes as diasRestantesDoMes } from "@/lib/baldes";

const r2 = (n: number): number => Math.round(n * 100) / 100;
const soma = (valores: number[]): number => r2(valores.reduce((s, v) => s + v, 0));

export interface MesAno {
  mes: number;
  ano: number;
}

// Mês + delta (pode ser negativo), virando o ano quando precisa.
export function somarMeses({ mes, ano }: MesAno, delta: number): MesAno {
  const indice = ano * 12 + (mes - 1) + delta;
  return { ano: Math.floor(indice / 12), mes: (indice % 12) + 1 };
}

// -1 antes, 0 igual, 1 depois.
export function compararMes(a: MesAno, b: MesAno): -1 | 0 | 1 {
  const d = a.ano * 12 + a.mes - (b.ano * 12 + b.mes);
  return d < 0 ? -1 : d > 0 ? 1 : 0;
}

// Média mensal das receitas dos (até) 3 meses ANTERIORES ao mês visto. Só conta mês em que houve receita:
// quem começou a usar o app há 1 mês não tem "3 meses de zero". 0 = sem histórico.
export function mediaDeReceitasAnteriores(
  receitas: { valor: number; data: string }[],
  { mes, ano }: MesAno,
): number {
  const totais = [1, 2, 3].map((atras) => {
    const m = somarMeses({ mes, ano }, -atras);
    const prefixo = `${m.ano}-${String(m.mes).padStart(2, "0")}-`;
    return soma(receitas.filter((r) => r.data.startsWith(prefixo)).map((r) => r.valor));
  });
  const comReceita = totais.filter((t) => t > 0);
  return comReceita.length === 0 ? 0 : r2(soma(comReceita) / comReceita.length);
}

export interface EntradaProjecao {
  receitas: { valor: number; status: StatusPagamento }[]; // do mês
  despesasLancadas: number[]; // valores das despesas do mês (pagas e a pagar)
  fixosPendentes: number[]; // fixos ativos ainda não lançados neste mês
  provisoesPendentes: number[]; // provisões do mês ainda pendentes
  mediaReceitas: number; // mediaDeReceitasAnteriores; 0 se não há histórico
}

export interface ProjecaoMes {
  receitaRecebida: number;
  receitaAReceber: number;
  // Quanto falta para chegar na média histórica (0 se o que foi lançado já cobre).
  receitaEstimada: number;
  receitaEsperada: number;
  despesasLancadas: number;
  fixosPendentes: number;
  provisoesPendentes: number;
  // Fixos + provisões que ainda vão cair neste mês.
  aindaVem: number;
  sobra: number;
}

// A Sobra é de quem olha (E1, decisão de 12/11/2026): do que é da família conta só a parte da pessoa (`fracao`, a regra
// da Divisão); o que é só dela conta inteiro. Sem isso cada gasto da família saía inteiro da renda privada de uma
// pessoa, como se o outro não pagasse a parte dele.
export function suaParte(valor: number, respType: string, fracao: number): number {
  return respType === "casal" ? r2(valor * fracao) : valor;
}

// Sobra do mês = receita esperada − o que já saiu ou está a pagar − o que ainda vem.
// A receita esperada é o que foi lançado (recebido + a receber) OU a média dos meses anteriores, o que for
// maior: com um salário só lançado, o outro ainda "vem" pela média até ser lançado.
export function projetarMes(e: EntradaProjecao): ProjecaoMes {
  const receitaRecebida = soma(e.receitas.filter((r) => r.status === "Pago").map((r) => r.valor));
  const receitaAReceber = soma(e.receitas.filter((r) => r.status !== "Pago").map((r) => r.valor));
  const lancada = r2(receitaRecebida + receitaAReceber);
  const receitaEstimada = r2(Math.max(0, e.mediaReceitas - lancada));
  const receitaEsperada = r2(lancada + receitaEstimada);
  const despesasLancadas = soma(e.despesasLancadas);
  const fixosPendentes = soma(e.fixosPendentes);
  const provisoesPendentes = soma(e.provisoesPendentes);
  const aindaVem = r2(fixosPendentes + provisoesPendentes);
  return {
    receitaRecebida,
    receitaAReceber,
    receitaEstimada,
    receitaEsperada,
    despesasLancadas,
    fixosPendentes,
    provisoesPendentes,
    aindaVem,
    sobra: r2(receitaEsperada - despesasLancadas - aindaVem),
  };
}

export interface MesComprometido extends MesAno {
  lancado: number; // lançamentos "A Pagar" desse mês (parcelas e contas já cadastradas)
  fixos: number; // fixos ativos que ainda não têm lançamento nesse mês
  provisoes: number;
  total: number;
}

// O que já está assumido nos `n` meses depois do mês visto. Os fixos ativos contam como repetindo todo mês
// (menos os que já viraram lançamento, que entram em "lançado"). "Já virou lançamento" é a mesma regra da Sobra
// (fixosJaCobertos): o do próprio fixo ou um lançado à mão igual a ele. Sem descrição e categoria nos lançamentos,
// só o `recorrente_id` conta.
export function comprometidoProximosMeses(
  e: {
    lancamentos: { valor: number; data: string; recorrente_id: string | null; descricao?: string; categoria_id?: string }[]; // despesas "A Pagar"
    fixos: { id: string; valor: number; descricao?: string; categoria_id?: string }[]; // ativos
    provisoes: { valor: number; data_prevista: string }[]; // pendentes
  },
  de: MesAno,
  n = 3,
): MesComprometido[] {
  const fixosComChave = e.fixos.map((f) => ({ ...f, descricao: f.descricao ?? "", categoria_id: f.categoria_id ?? "" }));
  return Array.from({ length: n }, (_, i) => {
    const m = somarMeses(de, i + 1);
    const prefixo = `${m.ano}-${String(m.mes).padStart(2, "0")}-`;
    const doMes = e.lancamentos.filter((l) => l.data.startsWith(prefixo));
    const jaLancados = fixosJaCobertos(
      fixosComChave,
      doMes.map((l) => ({ ...l, descricao: l.descricao ?? "", categoria_id: l.categoria_id ?? "" })),
    );
    const lancado = soma(doMes.map((l) => l.valor));
    const fixos = soma(e.fixos.filter((f) => !jaLancados.has(f.id)).map((f) => f.valor));
    const provisoes = soma(e.provisoes.filter((p) => p.data_prevista.startsWith(prefixo)).map((p) => p.valor));
    return { ...m, lancado, fixos, provisoes, total: r2(lancado + fixos + provisoes) };
  });
}

// Dias que faltam no mês de hoje, contando hoje (hoje = "YYYY-MM-DD"). A regra é a de baldes.diasRestantesNoMes; este
// atalho só fixa o mês no de hoje.
export function diasRestantesNoMes(hoje: string): number {
  const [ano, mes] = hoje.split("-").map(Number);
  return diasRestantesDoMes(mes, ano, hoje);
}

// Sobra dividida pelos dias que faltam; null quando não há o que dividir.
export function sobraPorDia(sobra: number, dias: number): number | null {
  return dias > 0 && sobra > 0 ? r2(sobra / dias) : null;
}
