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
  // Nada lançado não é "R$ X a menos": quase sempre é falta de lançar, não economia.
  if (atual === 0) return ateDia === undefined ? "Nenhum gasto lançado neste mês" : "Nenhum gasto lançado neste mês até hoje";
  if (anterior === 0) return `Sem gastos ${trecho} para comparar`;
  const diferenca = Math.round((atual - anterior) * 100) / 100;
  if (diferenca === 0) return `O mesmo que ${trecho}`;
  return `${fmtBRL(Math.abs(diferenca))} a ${diferenca > 0 ? "mais" : "menos"} que ${trecho}`;
}

// Gatilho (Fogg): quantos dias faz desde o último lançamento até `hoje` (YYYY-MM-DD). Abaixo de `minimoDias` (ou sem
// lançamento anterior) devolve `null` para não incomodar quem está em dia.
export function diasSemLancar(
  ultimaData: string | null | undefined,
  hoje: string,
  minimoDias = 5,
): number | null {
  if (!ultimaData || ultimaData > hoje) return null;
  const [a1, m1, d1] = ultimaData.split("-").map(Number);
  const [a2, m2, d2] = hoje.split("-").map(Number);
  const t1 = Date.UTC(a1, m1 - 1, d1);
  const t2 = Date.UTC(a2, m2 - 1, d2);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return null;
  const dias = Math.round((t2 - t1) / 86_400_000);
  return dias >= minimoDias ? dias : null;
}

export interface PassoConfiguracao {
  id: "familia" | "renda" | "contas" | "parceiro";
  rotulo: string;
  feito: boolean;
  href?: string;
}

// Checklist de configuração com progresso dotado ("Criar a família" já nasce concluído). Reúne num único lugar os
// três passos que antes ficavam espalhados entre o indicador de sobra e o rodapé.
export function passosConfiguracao(opts: {
  semRenda: boolean;
  contasDisponiveis: boolean;
  temContas: boolean;
  temSegundoMembro: boolean;
  temVaga: boolean;
  temConvitePendente: boolean;
}): {
  passos: PassoConfiguracao[];
  feitos: number;
  total: number;
  completo: boolean;
} {
  const passos: PassoConfiguracao[] = [
    { id: "familia", rotulo: "Criar a família", feito: true },
    {
      id: "renda",
      rotulo: "Lançar a renda do mês",
      feito: !opts.semRenda,
      href: "/lancamentos/novo?tipo=Receita",
    },
  ];
  if (opts.contasDisponiveis) {
    passos.push({
      id: "contas",
      rotulo: "Cadastrar contas para ver os saldos",
      feito: opts.temContas,
      href: "/conta/contas",
    });
  }
  if (opts.temSegundoMembro || opts.temVaga) {
    passos.push({
      id: "parceiro",
      rotulo:
        opts.temConvitePendente && !opts.temSegundoMembro
          ? "Convite enviado para a família"
          : "Convidar parceiro(a) para a família",
      feito: opts.temSegundoMembro || opts.temConvitePendente,
      href: "/convites",
    });
  }
  const feitos = passos.filter((p) => p.feito).length;
  const total = passos.length;
  return { passos, feitos, total, completo: feitos === total };
}
