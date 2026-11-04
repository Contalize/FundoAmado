// Números da faixa de indicadores do Início. Mesma regra do resto da tela: o mês de um lançamento é a data dele
// (competência) e "gasto" é tudo que não é receita.
import { fmtBRL, MONTH_NAMES } from "./format";
import type { MesAno } from "./projecao";

// Gasto com data no mês; com `ateDia`, só do dia 1 até ele.
export function gastoAteODia(
  lancamentos: { data: string; valor: number; tipo: string }[],
  { mes, ano }: MesAno,
  ateDia?: number,
): number {
  const prefixo = `${ano}-${String(mes).padStart(2, "0")}-`;
  const total = lancamentos
    .filter(
      (l) =>
        l.tipo !== "Receita" &&
        l.data.startsWith(prefixo) &&
        (ateDia === undefined || Number(l.data.slice(8, 10)) <= ateDia),
    )
    .reduce((s, l) => s + l.valor, 0);
  return Math.round(total * 100) / 100;
}

// Frase neutra (Ψ8: sem "bom" nem "ruim") que compara o gasto do mês visto com o do anterior. Mês em andamento
// (`ateDia`): os dois só até esse dia — no dia 4, contra 1 a 4 de outubro; 4 dias contra um mês inteiro enganaria.
export function textoComparativo(atual: number, anterior: number, mesAnterior: MesAno, ateDia?: number): string {
  const nome = MONTH_NAMES[mesAnterior.mes - 1].toLowerCase();
  const ultimoDia = new Date(mesAnterior.ano, mesAnterior.mes, 0).getDate();
  // Dia 31 contra um mês de 30 dias: o anterior conta inteiro.
  const trecho =
    ateDia === undefined || ateDia >= ultimoDia
      ? `em ${nome}`
      : ateDia === 1
        ? `em 1º de ${nome}`
        : `de 1 a ${ateDia} de ${nome}`;
  if (anterior === 0) return `Sem gastos ${trecho} para comparar`;
  const diferenca = Math.round((atual - anterior) * 100) / 100;
  if (diferenca === 0) return `O mesmo que ${trecho}`;
  return `${fmtBRL(Math.abs(diferenca))} a ${diferenca > 0 ? "mais" : "menos"} que ${trecho}`;
}
