// Regras do lançamento pelo "+" por forma de pagamento. O modal mostra os campos que a forma pede e a action
// (criarLancamentoRapido) confere as mesmas regras: o dinheiro tem sempre origem (conta ou cartão) para o saldo e a
// fatura baterem.
import { gerarParcelas, ehCredito, ehDebitoAutomatico, normalizarDescricao } from "@/lib/lancamentos";
import { vencimentosDasParcelas } from "@/lib/cartoes";
import { contaServeResp } from "@/lib/contas";
import type { ResponsavelTipo, TipoConta, TipoLancamento } from "@/lib/supabase/types";

export interface RegraDaForma {
  // De onde sai (ou onde entra) o dinheiro: cartão só em gasto no crédito; todo o resto, uma conta.
  origem: "cartao" | "conta";
  // Boleto: "Já paguei" (sai hoje) ou "Agendar" (fica a pagar até o vencimento).
  podeAgendar: boolean;
  // Débito automático: pode virar fixo ("repete todo mês").
  podeRepetir: boolean;
  // Crédito: pode parcelar (as parcelas seguem nas faturas seguintes).
  podeParcelar: boolean;
}

export function regraDaForma(formaNome: string | undefined, tipo: TipoLancamento): RegraDaForma {
  const gasto = tipo === "Despesa";
  const credito = gasto && ehCredito(formaNome);
  return {
    origem: credito ? "cartao" : "conta",
    podeAgendar: gasto && normalizarDescricao(formaNome ?? "").includes("boleto"),
    podeRepetir: gasto && ehDebitoAutomatico(formaNome),
    podeParcelar: credito,
  };
}

export interface ContaParaEscolha {
  id: string;
  resp_type: ResponsavelTipo;
  tipo?: TipoConta;
}

// Contas que servem ao lançamento. Lançamento avulso: a regra do banco (lancamentos_guard_conta). Fixo ("repete
// todo mês"): mais estrita, porque o fixo do casal é lançado por quem abrir o app primeiro, e a conta pessoal de um só
// aceita lançamento do casal gravado pelo dono (0035, recorrentes_guard_conta): fixo do casal só em conta do casal,
// fixo pessoal só em conta pessoal.
export function contasQueServem<T extends ContaParaEscolha>(contas: T[], resp: ResponsavelTipo, repetir: boolean): T[] {
  return contas.filter((c) => (repetir ? c.resp_type === resp : contaServeResp(c, resp)));
}

export interface UsoDeConta {
  forma_pagamento_id: string;
  conta_id: string | null;
  cartao_id?: string | null;
}

// Do histórico (mais novo primeiro): a conta usada por último com cada forma ("Pix → Nubank") e o último cartão.
export function contasDoHistorico(historico: UsoDeConta[]): { porForma: Record<string, string>; cartao: string | null } {
  const porForma: Record<string, string> = {};
  let cartao: string | null = null;
  for (const l of historico) {
    if (l.conta_id && !Object.hasOwn(porForma, l.forma_pagamento_id)) porForma[l.forma_pagamento_id] = l.conta_id;
    if (!cartao && l.cartao_id) cartao = l.cartao_id;
  }
  return { porForma, cartao };
}

// Conta que já vem marcada: a da última vez com esta forma; em dinheiro, a carteira; com uma conta só, ela. Sem
// pista, nenhuma (a pessoa escolhe: chutar a conta erraria o saldo em silêncio).
export function contaSugerida(p: {
  contas: ContaParaEscolha[];
  formaId: string;
  formaNome: string | undefined;
  porForma: Record<string, string>;
}): string {
  const servem = (id: string | undefined) => (id && p.contas.some((c) => c.id === id) ? id : "");
  const doHistorico = servem(p.porForma[p.formaId]);
  if (doHistorico) return doHistorico;
  if (normalizarDescricao(p.formaNome ?? "").includes("dinheiro")) {
    const carteira = p.contas.find((c) => c.tipo === "carteira");
    if (carteira) return carteira.id;
  }
  return p.contas.length === 1 ? p.contas[0].id : "";
}

// Prévia das parcelas no cartão: o valor de cada uma (fecham o total em centavos) e a fatura em que cai.
export function previaDoParcelamento(p: {
  total: number;
  parcelas: number;
  hoje: string;
  primeiraFatura: string;
  diaVencimento: number;
}): { valor: number; vencimento: string }[] {
  const valores = gerarParcelas(p.total, p.parcelas, new Date(`${p.hoje}T12:00:00`)).map((x) => x.valor);
  const vencimentos = vencimentosDasParcelas(p.primeiraFatura, p.parcelas, p.diaVencimento);
  return valores.map((valor, i) => ({ valor, vencimento: vencimentos[i] }));
}
