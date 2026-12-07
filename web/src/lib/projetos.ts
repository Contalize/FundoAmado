import { fmtBRL, fmtDataBR } from "./format";
import { dataNaFaixa } from "./lancamentos";
import { ehModelo, ehSugerido, type ModeloProjeto } from "./modelos";
import { rangeDoMes, somarDias } from "./periodo";
import { porPrazoEPrioridade } from "./tarefas";
import type { Categoria, Lancamento, Projeto, ProjetoEtapa, Tarefa } from "./supabase/types";

export interface GastoProjeto {
  pago: number;
  aPagar: number;
  total: number; // pago + a pagar
}

export const SEM_GASTO: GastoProjeto = { pago: 0, aPagar: 0, total: 0 };

// Gasto de cada projeto = despesas ligadas a ele (calculado, nunca gravado), separado em pago e a pagar: o
// "a pagar" já está comprometido, mas ainda não saiu. Receita ligada (ex.: reembolso) não entra nem abate.
// Soma arredondada a centavos para "faltam R$ 0,00" não virar "R$ 0,00 acima" por erro de ponto flutuante.
export function gastoPorProjeto(
  linhas: Pick<Lancamento, "projeto_id" | "tipo" | "valor" | "status_pagamento">[],
): Map<string, GastoProjeto> {
  const mapa = new Map<string, GastoProjeto>();
  const somar = (a: number, b: number) => Math.round((a + b) * 100) / 100;
  for (const l of linhas) {
    if (!l.projeto_id || l.tipo !== "Despesa") continue;
    const g = mapa.get(l.projeto_id) ?? { ...SEM_GASTO };
    if (l.status_pagamento === "Pago") g.pago = somar(g.pago, l.valor);
    else g.aPagar = somar(g.aPagar, l.valor);
    g.total = somar(g.pago, g.aPagar);
    mapa.set(l.projeto_id, g);
  }
  return mapa;
}

// Próxima etapa de cada projeto: a não concluída (menos de 100%) de prazo mais cedo. Etapa sem prazo só
// aparece se nenhuma outra tiver prazo; empate fica com a primeira da lista (venha ela na ordem de criação).
export function proximaEtapaPorProjeto<T extends Pick<ProjetoEtapa, "projeto_id" | "pct_fisico" | "prazo">>(
  etapas: T[],
): Map<string, T> {
  const mapa = new Map<string, T>();
  for (const e of etapas) {
    if (e.pct_fisico >= 100) continue;
    const atual = mapa.get(e.projeto_id);
    if (!atual || (e.prazo && (!atual.prazo || e.prazo < atual.prazo))) mapa.set(e.projeto_id, e);
  }
  return mapa;
}

// Prazo que passou só pesa em projeto ativo; concluído não tem mais prazo a cumprir.
export const prazoPassou = (p: Pick<Projeto, "status" | "data_limite">, hoje: string): boolean =>
  p.status === "Ativo" && !!p.data_limite && p.data_limite < hoje;

// "Faz parte da viagem?" (0036): o projeto é sugerido ao gasto feito no seu período, de data_inicio a data_limite
// (inclusive), se estiver ativo e tiver o mesmo escopo do gasto. Sem as duas datas, nunca: projeto antigo (sem início)
// não aparece em todo lançamento. A sugestão é só um chip; ligar é sempre um toque da pessoa.
export type ProjetoDoPeriodo = Pick<Projeto, "id" | "nome" | "status" | "resp_type" | "resp_member_id" | "data_limite"> &
  Partial<Pick<Projeto, "icone" | "data_inicio">>;

export function projetosDoPeriodo<T extends ProjetoDoPeriodo>(
  projetos: T[],
  data: string,
  respType: "casal" | "member",
  memberId: string,
): T[] {
  return projetos
    .filter(
      (p) =>
        p.status === "Ativo" &&
        !!p.data_inicio &&
        !!p.data_limite &&
        p.data_inicio <= data &&
        data <= p.data_limite &&
        projetoServeAoEscopo(p, respType, memberId),
    )
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

// Mesmo escopo do lançamento: de todos com de todos; o individual, só com o da mesma pessoa. É a regra do gatilho
// guard_projeto_escopo (0004), conferida antes de gravar para a mensagem ser clara.
export const projetoServeAoEscopo = (
  p: Pick<Projeto, "resp_type" | "resp_member_id">,
  respType: "casal" | "member",
  respMemberId: string | null,
): boolean => p.resp_type === respType && (respType === "casal" || p.resp_member_id === respMemberId);

// Início depois do fim não é período (o banco também recusa, 0036).
export const periodoInvalido = (inicio: string | null, fim: string | null): string | null =>
  inicio && fim && inicio > fim ? "A data de início precisa ser no máximo a data final." : null;

// Confirmação de excluir: diz qual projeto e o que vai junto (etapas e cotações saem em cascata) e o que fica.
export function avisoExclusao(nome: string, qtd: { etapas: number; cotacoes: number; lancamentos: number }): string {
  const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;
  const vaoJunto = [
    qtd.etapas > 0 && n(qtd.etapas, "etapa", "etapas"),
    qtd.cotacoes > 0 && n(qtd.cotacoes, "cotação", "cotações"),
  ].filter(Boolean);
  const ficam =
    qtd.lancamentos > 0
      ? `${n(qtd.lancamentos, "lançamento ligado", "lançamentos ligados")} e as metas do projeto`
      : "Lançamentos e metas ligados";
  return [
    `Excluir o projeto "${nome}"?`,
    vaoJunto.length > 0 && `Vão junto ${vaoJunto.join(" e ")}.`,
    `${ficam} continuam, só sem o vínculo.`,
  ]
    .filter(Boolean)
    .join(" ");
}

// ── Cotação que vira gasto (Fase 1, migração 0021) ──

const centavos = (reais: number) => Math.round(reais * 100);
// Até 2 casas: com 3, a soma das parcelas não fecharia exata no numeric(12,2) do banco.
const emCentavosExatos = (v: number) => Number.isFinite(v) && centavos(v) / 100 === v;
// dataNaFaixa sozinha aceita "2026-02-30"; o Date normaliza a data impossível e a volta não bate.
const dataValida = (d: string | null): d is string => !!d && dataNaFaixa(d) && somarDias(d, 0) === d;

// Mesmo dia do mês, `meses` depois. Dia que não existe no mês de destino (31 em abril, 30 em fevereiro) vira o
// último dia dele, em vez de transbordar para o mês seguinte.
function mesesDepois(data: string, meses: number): string {
  const [ano, mes, dia] = data.split("-").map(Number);
  const i = mes - 1 + meses;
  const { inicio, fimExclusivo } = rangeDoMes((i % 12) + 1, ano + Math.floor(i / 12));
  const alvo = somarDias(inicio, dia - 1);
  return alvo < fimExclusivo ? alvo : somarDias(fimExclusivo, -1);
}

export type PlanoDePagamento =
  | { ok: true; parcelas: { data: string; valor: number }[] }
  | { ok: false; erro: string };

// Pagamentos da cotação escolhida: o sinal (se houver) na data dele e o restante em parcelas mensais no mesmo dia
// do mês. Competência = vencimento (contrato, não cartão: por isso não é gerarParcelas). Em centavos inteiros; a
// sobra da divisão vai na 1ª parcela, para a soma fechar o total exato.
export function planoDePagamento(args: {
  total: number;
  sinal: number;
  dataSinal: string | null;
  parcelas: number;
  primeiroVencimento: string;
}): PlanoDePagamento {
  const { total, sinal, dataSinal, parcelas, primeiroVencimento } = args;
  const erro = (mensagem: string): PlanoDePagamento => ({ ok: false, erro: mensagem });
  if (!emCentavosExatos(total) || total <= 0) return erro("Informe um total maior que zero, com até 2 casas.");
  if (!emCentavosExatos(sinal) || sinal < 0) return erro("Informe um sinal de zero ou mais, com até 2 casas.");
  if (sinal > total) return erro("O sinal não pode passar do total.");
  if (sinal > 0 && !dataValida(dataSinal)) return erro("Informe a data do sinal, entre os anos 2000 e 2100.");
  if (!Number.isInteger(parcelas) || parcelas < 0) return erro("Informe um número inteiro de parcelas.");

  const restante = centavos(total) - centavos(sinal);
  const n = restante > 0 ? parcelas : 0; // sem restante, só o sinal: as parcelas pedidas não contam
  if (restante > 0 && n === 0) return erro("Informe em quantas parcelas fica o restante.");
  if ((sinal > 0 ? 1 : 0) + n > 48) return erro("Até 48 pagamentos."); // limite de parcelas da 0018
  if (restante < n) return erro("Cada parcela precisa ser de pelo menos R$ 0,01."); // banco: valor > 0
  if (n > 0 && !dataValida(primeiroVencimento)) {
    return erro("Informe o primeiro vencimento, entre os anos 2000 e 2100.");
  }
  if (n > 0 && !dataNaFaixa(mesesDepois(primeiroVencimento, n - 1))) return erro("As parcelas passam do ano 2100.");

  const pagamentos = sinal > 0 && dataSinal ? [{ data: dataSinal, valor: sinal }] : [];
  const base = n > 0 ? Math.floor(restante / n) : 0;
  for (let i = 0; i < n; i++) {
    const c = i === 0 ? restante - base * (n - 1) : base;
    pagamentos.push({ data: mesesDepois(primeiroVencimento, i), valor: c / 100 });
  }
  return { ok: true, parcelas: pagamentos };
}

export interface SituacaoDoItem {
  item: string; // chave do item (lower + trim), a mesma do agrupamento da página do projeto
  escolhida: string | null; // id da cotação
  parcelasAPagar: number;
  parcelasPagas: number;
  valorAPagar: number;
  valorPago: number;
}

// Situação de cada item do projeto, na ordem em que o item aparece. Agrupa por lower + trim, como o banco
// (lower(item), 0004; o app já grava o item sem espaço nas pontas): acento conta, por isso não é o normalizar() de
// compras. Escolhida: a cotação com parcela a pagar (a escolha em curso); senão a 'Aprovada' (mesmo sem
// lançamento); senão a que só tem pagos (escolha desfeita depois de pagar o sinal). Os totais somam os lançamentos
// de todas as cotações do item: o que já foi pago numa escolha desfeita continua gasto do item.
export function situacaoDasCotacoes(
  cotacoes: { id: string; item: string; status: string }[],
  lancamentos: { cotacao_id: string | null; status_pagamento: string; valor: number }[],
): SituacaoDoItem[] {
  const porCotacao = new Map<string, { pagas: number; aPagar: number; pago: number; devido: number }>(); // centavos
  for (const l of lancamentos) {
    if (!l.cotacao_id) continue;
    const t = porCotacao.get(l.cotacao_id) ?? { pagas: 0, aPagar: 0, pago: 0, devido: 0 };
    if (l.status_pagamento === "Pago") {
      t.pagas++;
      t.pago += centavos(l.valor);
    } else {
      t.aPagar++;
      t.devido += centavos(l.valor);
    }
    porCotacao.set(l.cotacao_id, t);
  }

  const itens = new Map<string, SituacaoDoItem>(); // valores em centavos até o fim
  const pesoDaEscolhida = new Map<string, number>();
  for (const c of cotacoes) {
    const chave = c.item.trim().toLowerCase();
    const s: SituacaoDoItem = itens.get(chave) ?? {
      item: chave,
      escolhida: null,
      parcelasAPagar: 0,
      parcelasPagas: 0,
      valorAPagar: 0,
      valorPago: 0,
    };
    const t = porCotacao.get(c.id);
    if (t) {
      s.parcelasAPagar += t.aPagar;
      s.parcelasPagas += t.pagas;
      s.valorAPagar += t.devido;
      s.valorPago += t.pago;
    }
    const peso = t?.aPagar ? 3 : c.status === "Aprovada" ? 2 : t ? 1 : 0;
    if (peso > (pesoDaEscolhida.get(chave) ?? 0)) {
      s.escolhida = c.id; // empate: fica a primeira
      pesoDaEscolhida.set(chave, peso);
    }
    itens.set(chave, s);
  }
  return [...itens.values()].map((s) => ({ ...s, valorAPagar: s.valorAPagar / 100, valorPago: s.valorPago / 100 }));
}

// Prévia do plano numa linha: "1 × R$ 4.500,00 em 04/12" · "Sinal R$ 1.000,00 em 10/11 + 5 × R$ 700,00 a partir
// de 10/12". A sobra dos centavos vai na 1ª parcela (planoDePagamento), então ela pode diferir das outras e
// aparece à parte em vez de arredondar a conta na tela.
export function resumoDoPlano(pagamentos: { data: string; valor: number }[], comSinal: boolean): string {
  const diaMes = (d: string) => fmtDataBR(d).slice(0, 5);
  const sinal = comSinal ? pagamentos[0] : undefined;
  const parcelas = comSinal ? pagamentos.slice(1) : pagamentos;
  const partes = sinal ? [`Sinal ${fmtBRL(sinal.valor)} em ${diaMes(sinal.data)}`] : [];
  const [primeira, ...demais] = parcelas;
  if (primeira && demais.length === 0) partes.push(`1 × ${fmtBRL(primeira.valor)} em ${diaMes(primeira.data)}`);
  if (primeira && demais.length > 0) {
    const quando = `a partir de ${diaMes(primeira.data)}`;
    partes.push(
      primeira.valor === demais[0].valor
        ? `${parcelas.length} × ${fmtBRL(primeira.valor)} ${quando}`
        : `1 × ${fmtBRL(primeira.valor)} + ${demais.length} × ${fmtBRL(demais[0].valor)} ${quando}`,
    );
  }
  return partes.join(" + ");
}

// Categoria já marcada ao escolher a cotação (Ψ1): a do último gasto do projeto; senão uma de Casa/Moradia, de
// preferência fora de "Despesa Fixa" (cotação é gasto pontual: "Moradia - Manutenção", não "Condomínio"); senão
// nenhuma, e a pessoa escolhe. `categorias` já vem só com as de despesa, na ordem da tela.
export function categoriaSugerida(
  categorias: Pick<Categoria, "id" | "nome" | "nivel1" | "nivel2">[],
  ultimaDoProjeto: string | null,
): string {
  if (ultimaDoProjeto && categorias.some((c) => c.id === ultimaDoProjeto)) return ultimaDoProjeto;
  const daCasa = categorias.filter((c) => [c.nivel2, c.nome].some((t) => /^(casa|moradia)\b/i.test(t)));
  return (daCasa.find((c) => c.nivel1 !== "Despesa Fixa") ?? daCasa[0])?.id ?? "";
}

// ── Modelos de projeto (Fase 2, migração 0022) ──

// A chave do que um modelo gerou é "<modelo>.<nome>" (lib/modelos.ts, com teste): o modelo sai dela, sem ler o
// projeto. Vale também para o que ficou no projeto depois de um Desfazer. Chave nula (feito à mão) → null.
export function modeloDaChave(chave: string | null | undefined): ModeloProjeto | null {
  const modelo = chave?.split(".")[0];
  return ehModelo(modelo) ? modelo : null;
}

// "prazo sugerido" ao lado do prazo: item gerado cuja entrada no modelo não tem fonte.
export function prazoSugerido(chave: string | null | undefined): boolean {
  const modelo = modeloDaChave(chave);
  return !!modelo && !!chave && ehSugerido(modelo, chave);
}

// Convite depois de aplicar o modelo (Ψ7): a tarefa cujo prazo caía antes do dia de aplicar nasce sem prazo (antes
// da 0026, nascia com o prazo desse dia), então gerada ainda Pendente sem prazo, ou com prazo até o dia em que nasceu,
// provavelmente já foi feita. O dia é o de Brasília, como hojeSP.
export function temTarefaParaConferir(
  tarefas: Pick<Tarefa, "modelo_chave" | "status" | "prazo" | "created_at">[],
): boolean {
  return tarefas.some(
    (t) =>
      !!t.modelo_chave &&
      t.status === "Pendente" &&
      (!t.prazo ||
        t.prazo <= new Date(t.created_at).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })),
  );
}

// ── Painel de decisão (Fase 3, sem migração) ──

const NO_PAINEL = 4; // Ψ9: até ~4 por bloco; o resto vira "e mais N"

export interface BlocoDoPainel<T> {
  itens: T[];
  mais: number; // quantos ficaram de fora
}

export interface PainelDoProjeto {
  decidir: BlocoDoPainel<{ item: string; cotacao: string; detalhe: string }>; // cotacao: a 1ª do item (âncora)
  vence: BlocoDoPainel<{ id: string; descricao: string; valor: number; detalhe: string }> & { total: number };
  tarefas: BlocoDoPainel<{ id: string; titulo: string; detalhe: string }>;
  // null: nada a mostrar (sem tarefas e nada contratado). contratado null: sem a 0021 ou nada contratado ainda.
  progresso: { feitas: number; tarefas: number; contratado: number | null; orcamento: number } | null;
}

const blocoDoPainel = <T>(lista: T[]): BlocoDoPainel<T> => ({
  itens: lista.slice(0, NO_PAINEL),
  mais: Math.max(0, lista.length - NO_PAINEL),
});

// dd/mm; de outro ano, com o ano (parcela antiga ou tarefa do ano que vem não fica ambígua).
const diaDoPainel = (d: string, hoje: string) =>
  d.slice(0, 4) === hoje.slice(0, 4) ? fmtDataBR(d).slice(0, 5) : fmtDataBR(d);

// O topo da página do projeto: o que precisa de vocês agora, em blocos de até 4 (Ψ9), em tom neutro (Ψ8).
// - Para decidir: item com 2+ cotações e nada em curso — nenhuma Aprovada e nenhuma parcela a pagar (a mesma regra
//   do botão Escolher na página; o pago de uma escolha desfeita não impede).
// - Vence: despesa "A Pagar" do projeto com vencimento (data_pagamento) até daqui a 30 dias, atrasadas primeiro.
//   Sem data de vencimento fica de fora, como no Início.
// - Próximas tarefas: as não concluídas, por prazo e prioridade; prazo de modelo sem fonte vem "(prazo sugerido)".
// - Progresso (Ψ7): tarefas feitas e contratado (soma das cotações escolhidas, as Aprovadas; a desfeita não conta,
//   mesmo com sinal pago, que já está em Pago). `parcelas` null = sem a 0021: sem contratado.
export function painelDoProjeto(args: {
  cotacoes: { id: string; item: string; valor: number; status: string }[];
  parcelas: { cotacao_id: string | null; status_pagamento: string; valor: number }[] | null;
  lancamentos: Pick<Lancamento, "id" | "descricao" | "valor" | "tipo" | "status_pagamento" | "data_pagamento">[];
  tarefas: Pick<Tarefa, "id" | "titulo" | "status" | "prazo" | "prioridade" | "modelo_chave">[];
  orcamento: number;
  hoje: string;
}): PainelDoProjeto {
  const { cotacoes, parcelas, lancamentos, tarefas, orcamento, hoje } = args;

  const aPagarPorItem = new Map(situacaoDasCotacoes(cotacoes, parcelas ?? []).map((s) => [s.item, s.parcelasAPagar]));
  const porItem = new Map<string, typeof cotacoes>();
  for (const c of cotacoes) {
    const chave = c.item.trim().toLowerCase(); // a mesma chave de situacaoDasCotacoes
    porItem.set(chave, [...(porItem.get(chave) ?? []), c]);
  }
  const decidir = [...porItem.entries()]
    .filter(([chave, cs]) => cs.length >= 2 && !aPagarPorItem.get(chave) && !cs.some((c) => c.status === "Aprovada"))
    .map(([, cs]) => {
      const valores = cs.map((c) => c.valor);
      const [menor, maior] = [Math.min(...valores), Math.max(...valores)];
      const faixa = menor === maior ? fmtBRL(menor) : `de ${fmtBRL(menor)} a ${fmtBRL(maior)}`;
      return { item: cs[0].item.trim(), cotacao: cs[0].id, detalhe: `${cs.length} cotações · ${faixa}` };
    });

  const limite = somarDias(hoje, 30);
  const vencendo = lancamentos
    .flatMap((l) =>
      l.tipo === "Despesa" && l.status_pagamento === "A Pagar" && l.data_pagamento && l.data_pagamento <= limite
        ? [{ ...l, vence: l.data_pagamento }]
        : [],
    )
    .sort((a, b) => a.vence.localeCompare(b.vence));
  const vence = vencendo.map((l) => ({
    id: l.id,
    descricao: l.descricao,
    valor: l.valor,
    detalhe:
      l.vence < hoje
        ? `venceu em ${diaDoPainel(l.vence, hoje)}`
        : l.vence === hoje
          ? "vence hoje"
          : `vence em ${diaDoPainel(l.vence, hoje)}`,
  }));

  const proximas = tarefas
    .filter((t) => t.status !== "Concluída")
    .sort(porPrazoEPrioridade)
    .map((t) => {
      let quando = "sem prazo";
      if (t.prazo === hoje) quando = "hoje";
      else if (t.prazo && t.prazo < hoje) quando = `era para ${diaDoPainel(t.prazo, hoje)}`;
      else if (t.prazo) quando = `até ${diaDoPainel(t.prazo, hoje)}`;
      return {
        id: t.id,
        titulo: t.titulo,
        detalhe: t.prazo && prazoSugerido(t.modelo_chave) ? `${quando} (prazo sugerido)` : quando,
      };
    });

  const somaAprovadas = cotacoes.filter((c) => c.status === "Aprovada").reduce((s, c) => s + centavos(c.valor), 0);
  const contratado = parcelas !== null && somaAprovadas > 0 ? somaAprovadas / 100 : null;
  const feitas = tarefas.length - proximas.length;

  return {
    decidir: blocoDoPainel(decidir),
    vence: { ...blocoDoPainel(vence), total: vencendo.reduce((s, l) => s + centavos(l.valor), 0) / 100 },
    tarefas: blocoDoPainel(proximas),
    progresso:
      tarefas.length > 0 || contratado !== null ? { feitas, tarefas: tarefas.length, contratado, orcamento } : null,
  };
}
