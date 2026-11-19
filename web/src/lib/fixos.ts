// Quando um fixo vira lançamento SOZINHO (MOTOR_E_PSICOLOGIA.md R5). Funções puras; a action só aplica.
//
// Regra, escolhida para nunca dar alarme falso nem dar como pago o que não foi:
//  • fixo comum (boleto, Pix, cartão…): entra como "A Pagar" na janela [vencimento − 7 dias, vencimento]. A janela
//    atravessa a virada do mês: o fixo do dia 1 entra no fim do mês anterior, já na competência do mês seguinte.
//    Passou do vencimento sem o app ter aberto? Não entra sozinho: o app não sabe se foi pago, e um
//    "atrasado" inventado seria pior que esperar a pessoa lançar (o botão manual segue lá);
//  • débito automático: o banco debita sozinho, então entra como "Pago" a partir do vencimento (nunca antes:
//    antes dele ficaria "A Pagar" para sempre e viraria "atrasado" sem ser).
// Nunca entra: o que já tem lançamento no mês (do próprio fixo OU lançado à mão — ver fixosJaCobertos), o que a
// pessoa pulou neste mês, e fixo individual de outra pessoa.
import { ehDebitoAutomatico, normalizarDescricao } from "@/lib/lancamentos";
import { rangeDoMes, somarDias } from "@/lib/periodo";
import { somarMeses } from "@/lib/projecao";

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

// O vencimento que está na janela de hoje: o deste mês ou o do seguinte (o do dia 1 entra a partir do dia 24 ou 25 do
// mês anterior). Nunca os dois: a janela tem 8 dias e os vencimentos distam um mês.
export function vencimentoNaJanela(diaVencimento: number, formaNome: string | undefined, hoje: string): string | null {
  const [ano, mes] = hoje.split("-").map(Number);
  const seguinte = somarMeses({ mes, ano }, 1);
  return (
    [vencimentoDoFixo(diaVencimento, mes, ano), vencimentoDoFixo(diaVencimento, seguinte.mes, seguinte.ano)].find(
      (vencimento) => deveLancarSozinho({ formaNome, vencimento, hoje }),
    ) ?? null
  );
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
    // Sem descrição ou sem categoria (quem chama não as tem), esse critério não vale.
    const nome = normalizarDescricao(f.descricao);
    const igual = soltos.some(
      (l) =>
        (nome !== "" && normalizarDescricao(l.descricao) === nome) ||
        (f.categoria_id !== "" && l.categoria_id === f.categoria_id && Math.abs(l.valor - f.valor) < 0.005),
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

// Dos fixos ativos, os que o app lança agora, cada um com o vencimento que está na janela (deste mês ou do seguinte):
// do usuário, ainda sem lançamento no mês desse vencimento e não pulados nele. `jaLancados` e `pulados` dizem, para o
// mês "YYYY-MM", que fixos ficam de fora.
export function escolherFixosParaLancar<T extends FixoParaLancar>(p: {
  fixos: T[];
  jaLancados: (mes: string) => Set<string>;
  pulados: (mes: string) => Set<string>;
  hoje: string; // YYYY-MM-DD
  memberId: string;
}): { fixo: T; vencimento: string }[] {
  return p.fixos.flatMap((fixo) => {
    if (!fixoEhDoUsuario(fixo, p.memberId)) return [];
    const vencimento = vencimentoNaJanela(fixo.dia_vencimento, fixo.formas_pagamento?.nome, p.hoje);
    if (!vencimento) return [];
    const mes = vencimento.slice(0, 7);
    return p.jaLancados(mes).has(fixo.id) || p.pulados(mes).has(fixo.id) ? [] : [{ fixo, vencimento }];
  });
}

// ── Fixo de valor que varia (água, luz, gás) ────────────────────────────────────────────────────────────
// O cadastro guarda um valor só, mas a conta de água ou de luz muda todo mês. Regra:
//  • os últimos lançamentos do fixo variaram entre si → o próximo entra com o valor do mais recente e pede
//    "confira na conta" (é o valor do último mês, não a conta deste);
//  • nunca variaram, ou ainda não há lançamento → entra com o valor do cadastro. Histórico estável e cadastro
//    diferente é reajuste feito no cadastro (o aluguel subiu): vale o cadastro, sem aviso.
// Em centavos inteiros: erro de ponto flutuante não pode virar "variou".
const MESES_DE_HISTORICO = 3;
const centavos = (reais: number) => Math.round(reais * 100);

export function valorDoProximo(
  cadastrado: number,
  recentes: number[], // do mais novo para o mais antigo
): { valor: number; conferir: boolean } {
  const [ultimo, ...antes] = recentes.map(centavos);
  if (antes.some((c) => c !== ultimo)) return { valor: ultimo / 100, conferir: true };
  return { valor: centavos(cadastrado) / 100, conferir: false };
}

export interface LancamentoDeFixo {
  recorrente_id: string | null;
  valor: number;
  data: string;
}

// [desde, ate): os 3 meses antes do mês de `data` (YYYY-MM-DD). O fixo gera um lançamento por mês, então a
// janela já é "os últimos 3 de cada".
export function janelaDoHistorico(data: string): { desde: string; ate: string } {
  const [ano, mes] = data.split("-").map(Number);
  const antes = somarMeses({ mes, ano }, -MESES_DE_HISTORICO);
  return { desde: rangeDoMes(antes.mes, antes.ano).inicio, ate: rangeDoMes(mes, ano).inicio };
}

// Valores do fixo na janela do mês de `data`, do mais novo para o mais antigo. Lançar e exibir usam a mesma
// janela, então o aviso que aparece depois é o que a regra decidiu ao lançar.
export function valoresAnteriores(historico: LancamentoDeFixo[], recorrenteId: string, data: string): number[] {
  const { desde, ate } = janelaDoHistorico(data);
  return historico
    .filter((l) => l.recorrente_id === recorrenteId && l.data >= desde && l.data < ate)
    .sort((a, b) => b.data.localeCompare(a.data))
    .map((l) => l.valor);
}

// "Confira na conta" sem coluna nova: refaz a regra na exibição. Pede conferência o lançamento do fixo que
// entrou com o valor do último mês e continua com ele (corrigido pela conta, o aviso some). O cadastro não
// decide o aviso: com histórico que variou, o valor é sempre o do último lançamento.
export function pedeConferencia(lancamento: LancamentoDeFixo, historico: LancamentoDeFixo[]): boolean {
  if (!lancamento.recorrente_id) return false;
  const anteriores = valoresAnteriores(historico, lancamento.recorrente_id, lancamento.data);
  return valorDoProximo(lancamento.valor, anteriores).conferir && centavos(anteriores[0]) === centavos(lancamento.valor);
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
