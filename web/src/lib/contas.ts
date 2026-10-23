import type { ResponsavelTipo, TipoConta } from "@/lib/supabase/types";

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
  if (!Number.isFinite(bruto) || Math.abs(bruto) >= 1e10) return null;
  return Math.round(bruto * 100) / 100;
}

// Saldo pode ser negativo (cheque especial): a soma é aritmética pura.
export const somarSaldos = (contas: { saldo: number }[]): number => contas.reduce((s, c) => s + c.saldo, 0);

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
