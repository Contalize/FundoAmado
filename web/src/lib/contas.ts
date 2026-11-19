import type { ResponsavelTipo, TipoConta } from "@/lib/supabase/types";
import { VALOR_MAXIMO } from "@/lib/form";
import { somarDias } from "@/lib/periodo";

export const TIPOS_CONTA: { id: TipoConta; nome: string }[] = [
  { id: "corrente", nome: "Conta corrente" },
  { id: "poupanca", nome: "Poupança" },
  { id: "carteira", nome: "Carteira" },
  { id: "investimento", nome: "Investimento" },
];

export const nomeDoTipoConta = (tipo: TipoConta): string =>
  TIPOS_CONTA.find((t) => t.id === tipo)?.nome ?? tipo;

export const ehTipoConta = (valor: unknown): valor is TipoConta =>
  TIPOS_CONTA.some((t) => t.id === valor);

// Mesma regra do trigger lancamentos_guard_conta: conta do casal só recebe lançamento do casal; conta
// pessoal (que só o dono enxerga) recebe os dois. O formulário só oferece as contas que servem.
export const contaServeResp = (conta: { resp_type: ResponsavelTipo }, resp: ResponsavelTipo): boolean =>
  conta.resp_type === "member" || resp === "casal";

// Saldo digitado pelo usuário: número finito, que cabe em numeric(12,2), arredondado em centavos.
// Pode ser negativo (cheque especial).
export function saldoValido(bruto: number): number | null {
  if (!Number.isFinite(bruto) || Math.abs(bruto) >= VALOR_MAXIMO) return null;
  return Math.round(bruto * 100) / 100;
}

// Saldo pode ser negativo (cheque especial): a soma é aritmética pura.
export const somarSaldos = (contas: { saldo: number }[]): number => contas.reduce((s, c) => s + c.saldo, 0);

// Dias do mês de `hoje` em que a conta terminou o dia no vermelho, contando hoje. Parte do saldo de agora e desfaz os
// movimentos do mais novo para o mais antigo (movimento com data futura conta como de hoje). Os bancos contam os dias
// sem juros pelo saldo do fim do dia, e a maioria por mês. `valor`: positivo entra, negativo sai.
export function diasNoVermelhoNoMes(saldoHoje: number, movimentos: { data: string; valor: number }[], hoje: string): number {
  const porDia = new Map<string, number>();
  for (const m of movimentos) {
    const dia = m.data > hoje ? hoje : m.data;
    porDia.set(dia, (porDia.get(dia) ?? 0) + Math.round(m.valor * 100));
  }
  const inicioDoMes = `${hoje.slice(0, 8)}01`;
  let saldo = Math.round(saldoHoje * 100); // em centavos: sem -0,0000001 virando "no vermelho"
  let dias = 0;
  for (let dia = hoje; dia >= inicioDoMes; dia = somarDias(dia, -1)) {
    if (saldo < 0) dias++;
    saldo -= porDia.get(dia) ?? 0; // vira o saldo do fim do dia anterior
  }
  return dias;
}

export interface ChequeEspecial {
  usado: number; // quanto do cheque especial está em uso agora
  livre: number | null; // quanto ainda dá para usar (null: limite não informado)
  diasRestantes: number | null; // dias sem juros que sobram no mês (null: não informado)
}

// Conta no vermelho: o que avisar. Conta no azul não tem aviso.
export function chequeEspecial(
  conta: { saldo: number; limite_cheque_especial: number | null; dias_sem_juros: number | null },
  diasNoVermelho: number,
): ChequeEspecial | null {
  if (conta.saldo >= 0) return null;
  const usado = -conta.saldo;
  return {
    usado,
    livre: conta.limite_cheque_especial === null ? null : Math.round((conta.limite_cheque_especial - usado) * 100) / 100,
    diasRestantes: conta.dias_sem_juros === null ? null : Math.max(0, conta.dias_sem_juros - diasNoVermelho),
  };
}

// Mesma regra que o banco aplica (check de contas diferentes, valor > 0), dita antes em português.
export function validarTransferencia(t: { origem: string; destino: string; valor: number; data: string }): string | null {
  if (!t.origem) return "Escolha a conta de origem.";
  if (!t.destino) return "Escolha a conta de destino.";
  if (t.origem === t.destino) return "Origem e destino precisam ser contas diferentes.";
  if (!Number.isFinite(t.valor) || t.valor <= 0) return "Informe um valor maior que zero.";
  if (!t.data) return "Informe a data.";
  // O campo de data do navegador aceita ano de 5 dígitos; o banco, só 2000–2100 (check da transferência).
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.data) || t.data < "2000-01-01" || t.data > "2100-12-31") {
    return "Informe uma data válida.";
  }
  return null;
}
