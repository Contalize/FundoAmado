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

// ── "Onde foi?": o local do gasto (iFood, Posto Shell), gravado em lancamentos.fornecedor ─────────────────────────
// Apps conhecidos de cada subcategoria: só o nome, em texto (sem logo nem nada de fora). Aparecem depois do histórico.
const APPS_DELIVERY = ["iFood", "99Food", "Rappi", "UaiRango", "aiqfome", "Zé Delivery"];
const APPS_TRANSPORTE = ["Uber", "99", "inDrive"];
const MAX_LUGARES = 8;

function appsConhecidos(categoriaNome: string | undefined): string[] {
  const n = normalizarDescricao(categoriaNome ?? "");
  if (n.includes("delivery")) return APPS_DELIVERY;
  if (n.includes("transporte") && n.includes("aplicativo")) return APPS_TRANSPORTE;
  return [];
}

// Delivery e transporte por aplicativo perguntam "Qual app?"; o resto, "Onde foi?".
export function perguntaDoLugar(categoriaNome: string | undefined): "Qual app?" | "Onde foi?" {
  return appsConhecidos(categoriaNome).length > 0 ? "Qual app?" : "Onde foi?";
}

// Do mais usado ao menos, juntando grafias iguais ("iFood", "ifood "), exibidas na mais usada. Vazios ficam de fora.
export function agruparLugares<T>(itens: T[], nomeDe: (i: T) => string | null | undefined, peso: (i: T) => number = () => 1) {
  const grupos = new Map<string, { total: number; grafias: Map<string, number> }>();
  for (const item of itens) {
    const nome = nomeDe(item)?.trim();
    if (!nome) continue;
    const chave = normalizarDescricao(nome);
    const g = grupos.get(chave) ?? { total: 0, grafias: new Map<string, number>() };
    g.total += peso(item);
    g.grafias.set(nome, (g.grafias.get(nome) ?? 0) + 1);
    grupos.set(chave, g);
  }
  return [...grupos.values()].map((g) => ({
    // A grafia mais usada; no empate, a primeira vista.
    nome: [...g.grafias].reduce((a, b) => (b[1] > a[1] ? b : a))[0],
    total: g.total,
  }));
}

// Locais já usados em cada categoria, do mais usado ao menos (histórico mais novo primeiro, lido sob a RLS).
export function lugaresDoHistorico(
  historico: { categoria_id: string; fornecedor?: string | null }[],
): Record<string, string[]> {
  const porCategoria = new Map<string, typeof historico>();
  for (const l of historico) {
    if (!l.fornecedor?.trim()) continue;
    porCategoria.set(l.categoria_id, [...(porCategoria.get(l.categoria_id) ?? []), l]);
  }
  const saida: Record<string, string[]> = {};
  for (const [categoria, linhas] of porCategoria) {
    saida[categoria] = agruparLugares(linhas, (l) => l.fornecedor)
      .sort((a, b) => b.total - a.total)
      .map((g) => g.nome);
  }
  return saida;
}

// Chips do "Onde foi?": os do histórico primeiro, depois os apps conhecidos que ainda não estão lá; no máximo 8.
// `ativo`, o local já escolhido, entra na frente se a lista não o tem (a categoria acabou de ser criada, por exemplo):
// escolhido e fora da tela, ele seria gravado sem ninguém ver.
export function lugaresParaEscolher(categoriaNome: string | undefined, doHistorico: string[], ativo = ""): string[] {
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const nome of [...doHistorico, ...appsConhecidos(categoriaNome)]) {
    const chave = normalizarDescricao(nome);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(nome);
  }
  const lista = saida.slice(0, MAX_LUGARES);
  return ativo && !lista.includes(ativo) ? [ativo, ...lista].slice(0, MAX_LUGARES) : lista;
}
