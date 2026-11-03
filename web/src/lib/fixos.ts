// Quando um fixo vira lançamento SOZINHO (MOTOR_E_PSICOLOGIA.md R5). Funções puras; a action só aplica.
//
// Regra, escolhida para nunca dar alarme falso nem dar como pago o que não foi:
//  • fixo comum (boleto, Pix, cartão…): entra como "A Pagar" na janela [vencimento − 7 dias, vencimento].
//    Passou do vencimento sem o app ter aberto? Não entra sozinho: o app não sabe se foi pago, e um
//    "atrasado" inventado seria pior que esperar a pessoa lançar (o botão manual segue lá);
//  • débito automático: o banco debita sozinho, então entra como "Pago" a partir do vencimento (nunca antes:
//    antes dele ficaria "A Pagar" para sempre e viraria "atrasado" sem ser).
// Nunca entra: o que já tem lançamento no mês (do próprio fixo OU lançado à mão — ver fixosJaCobertos), o que a
// pessoa pulou neste mês, e fixo individual de outra pessoa.
import { ehDebitoAutomatico, normalizarDescricao } from "@/lib/lancamentos";
import { somarDias } from "@/lib/periodo";

export const ANTECEDENCIA_DIAS = 7;

// Data de vencimento do fixo no mês (dia 31 em mês de 30 dias vira o último dia).
export function vencimentoDoFixo(diaVencimento: number, mes: number, ano: number): string {
  const dia = Math.min(diaVencimento, new Date(ano, mes, 0).getDate());
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

export function deveLancarSozinho(p: { formaNome: string | undefined; vencimento: string; hoje: string }): boolean {
  if (ehDebitoAutomatico(p.formaNome)) return p.hoje >= p.vencimento;
  return p.hoje <= p.vencimento && p.hoje >= somarDias(p.vencimento, -ANTECEDENCIA_DIAS);
}

// Fixo individual só vale para o dono (o RLS já esconde, isto é a segunda trava no código).
export const fixoEhDoUsuario = (
  f: { resp_type: "casal" | "member"; resp_member_id: string | null },
  memberId: string,
): boolean => f.resp_type === "casal" || f.resp_member_id === memberId;

// Fixos que já têm lançamento no mês: o gerado pelo próprio fixo (`recorrente_id`) ou um que a pessoa lançou à
// mão antes de cadastrar o fixo — mesma descrição, ou mesma categoria e valor. Na dúvida conta como coberto:
// errar para esse lado só deixa o fixo "pendente" (a pessoa lança com um toque); errar para o outro DOBRA a
// despesa do mês sem ninguém ter aprovado.
export function fixosJaCobertos(
  fixos: { id: string; descricao: string; categoria_id: string; valor: number }[],
  lancamentosDoMes: { recorrente_id: string | null; descricao: string; categoria_id: string; valor: number }[],
): Set<string> {
  const cobertos = new Set<string>();
  const doFixo = new Set(lancamentosDoMes.map((l) => l.recorrente_id).filter((id): id is string => !!id));
  const soltos = lancamentosDoMes.filter((l) => !l.recorrente_id);
  for (const f of fixos) {
    if (doFixo.has(f.id)) {
      cobertos.add(f.id);
      continue;
    }
    const nome = normalizarDescricao(f.descricao);
    const igual = soltos.some(
      (l) =>
        normalizarDescricao(l.descricao) === nome ||
        (l.categoria_id === f.categoria_id && Math.abs(l.valor - f.valor) < 0.005),
    );
    if (igual) cobertos.add(f.id);
  }
  return cobertos;
}

export interface FixoParaLancar {
  id: string;
  dia_vencimento: number;
  resp_type: "casal" | "member";
  resp_member_id: string | null;
  formas_pagamento: { nome: string } | null;
}

// Dos fixos ativos, os que o app lança agora: do usuário, ainda sem lançamento no mês, não pulados e dentro
// da janela.
export function escolherFixosParaLancar<T extends FixoParaLancar>(p: {
  fixos: T[];
  jaLancados: Set<string>;
  pulados: Set<string>;
  hoje: string; // YYYY-MM-DD
  memberId: string;
}): T[] {
  const [ano, mes] = p.hoje.split("-").map(Number);
  return p.fixos.filter(
    (f) =>
      fixoEhDoUsuario(f, p.memberId) &&
      !p.jaLancados.has(f.id) &&
      !p.pulados.has(f.id) &&
      deveLancarSozinho({
        formaNome: f.formas_pagamento?.nome,
        vencimento: vencimentoDoFixo(f.dia_vencimento, mes, ano),
        hoje: p.hoje,
      }),
  );
}

export interface LancamentoParaDetectarFixo {
  data: string;
  descricao: string;
  valor: number;
  categoria_id: string;
  forma_pagamento_id: string;
  resp_type: "casal" | "member";
  resp_member_id: string | null;
  recorrente_id: string | null;
}

export interface FixoSugerido {
  descricao: string;
  valor: number;
  diaVencimento: number;
  categoria_id: string;
  forma_pagamento_id: string;
  resp_type: "casal" | "member";
  resp_member_id: string | null;
}

// Sugere virar compromisso fixo o que apareceu à mão em 3+ meses distintos e ainda não é fixo.
export function detectarFixosSugeridos(
  lancamentos: LancamentoParaDetectarFixo[],
  fixosAtuais: { descricao: string }[],
): FixoSugerido[] {
  const jaFixos = new Set(fixosAtuais.map((f) => normalizarDescricao(f.descricao)).filter(Boolean));
  const ordenados = [...lancamentos].sort((a, b) => b.data.localeCompare(a.data));
  const grupos = new Map<string, { recente: LancamentoParaDetectarFixo; meses: Set<string> }>();

  for (const l of ordenados) {
    if (l.recorrente_id) continue;
    const chave = normalizarDescricao(l.descricao);
    if (!chave || jaFixos.has(chave)) continue;
    const mesAno = l.data.slice(0, 7);
    const g = grupos.get(chave);
    if (g) g.meses.add(mesAno);
    else grupos.set(chave, { recente: l, meses: new Set([mesAno]) });
  }

  return [...grupos.values()]
    .filter((g) => g.meses.size >= 3)
    .map(({ recente }) => ({
      descricao: recente.descricao.trim(),
      valor: recente.valor,
      diaVencimento: Math.min(31, Math.max(1, Number(recente.data.slice(8, 10)) || 1)),
      categoria_id: recente.categoria_id,
      forma_pagamento_id: recente.forma_pagamento_id,
      resp_type: recente.resp_type,
      resp_member_id: recente.resp_member_id,
    }));
}
