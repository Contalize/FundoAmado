"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext, type HouseholdContext } from "@/lib/household";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { msgErro } from "@/lib/erros";
import { ausenteNoBanco, historicoDosFixos } from "@/lib/consulta";
import { ehUuid, numero, numeroBR, opcional, porcentagem, texto, VALOR_MAXIMO } from "@/lib/form";
import {
  escolherFixosParaLancar,
  fixoEhDoUsuario,
  fixosJaCobertos,
  valorDoProximo,
  valoresAnteriores,
  vencimentoDoFixo,
  type LancamentoDeFixo,
} from "@/lib/fixos";
import { hojeSP, rangeDoMes } from "@/lib/periodo";
import { somarMeses } from "@/lib/projecao";
import { dataNaFaixa, ehDebitoAutomatico, statusDaFixa } from "@/lib/lancamentos";
import { resolverPagador } from "@/lib/pagador";
import type { Recorrente } from "@/lib/supabase/types";
import { excluirLancamento } from "../lancamentos/actions";
import { lancarReceitasFixasSozinhas } from "./receitas-fixas-actions";

type RecorrenteComForma = Recorrente & { formas_pagamento: { nome: string } | null };

// Update/delete que não achou a linha (outra família, ou já apagada por outra pessoa) não é "salvo".
const FIXO_SUMIU = "Fixo não encontrado. Recarregue a página.";
const PROVISAO_SUMIU = "Provisão não encontrada. Recarregue a página.";

function revalidarPlanejamento() {
  revalidatePath("/orcamento");
  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
}

// "casal" → divide por splitPct; senão só vale o id do próprio usuário (individual).
function lerResponsavel(formData: FormData, ctx: HouseholdContext) {
  const resp = texto(formData, "resp") || "casal";
  if (resp === "casal") {
    const pct = porcentagem(formData.get("splitPct") ?? "50");
    if (pct === null) return null;
    return { resp_type: "casal" as const, resp_member_id: null, split_pct: pct };
  }
  if (resp !== ctx.memberId) return null;
  return { resp_type: "member" as const, resp_member_id: resp, split_pct: null };
}

// Na edição o responsável nunca muda (senão um membro tira uma linha Casal do outro).
// Só linhas Casal mandam splitPct; em linha individual o check do banco rejeita.
function lerSplitEdicao(formData: FormData): { split_pct?: number } | null {
  const raw = formData.get("splitPct");
  if (raw === null) return {};
  const pct = porcentagem(raw);
  return pct === null ? null : { split_pct: pct };
}

// ── Orçamento ───────────────────────────────────────────────────
export async function salvarOrcamento(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const definir: { household_id: string; categoria_id: string; valor: number }[] = [];
    const remover: string[] = [];
    for (const [key, raw] of formData.entries()) {
      if (!key.startsWith("orc_")) continue;
      const categoriaId = key.slice(4);
      const valor = Math.round(numeroBR(String(raw ?? "")) * 100) / 100;
      if (!Number.isFinite(valor) || valor < 0) return falha("Valor de orçamento inválido.");
      if (valor >= VALOR_MAXIMO) return falha("Valor acima do limite.");
      if (valor > 0) {
        definir.push({
          household_id: ctx.householdId,
          categoria_id: categoriaId,
          valor,
        });
      } else {
        remover.push(categoriaId);
      }
    }

    // As chaves "orc_<id>" vêm do formulário: todas têm que ser categorias desta família.
    const ids = [...new Set([...definir.map((d) => d.categoria_id), ...remover])];
    if (ids.some((id) => !ehUuid(id))) return falha("Categoria inválida.");
    if (ids.length) {
      const { data: daFamilia, error: erroCategorias } = await supabase
        .from("categorias")
        .select("id")
        .eq("household_id", ctx.householdId)
        .in("id", ids);
      if (erroCategorias) return falha(msgErro(erroCategorias, "Não foi possível salvar o orçamento."));
      if ((daFamilia?.length ?? 0) !== ids.length) return falha("Categoria inválida.");
    }

    if (definir.length) {
      const { error } = await supabase
        .from("orcamentos")
        .upsert(definir, { onConflict: "household_id,categoria_id" });
      if (error) return falha(msgErro(error, "Não foi possível salvar o orçamento."));
    }
    if (remover.length) {
      const { error } = await supabase
        .from("orcamentos")
        .delete()
        .eq("household_id", ctx.householdId)
        .in("categoria_id", remover);
      if (error) return falha(msgErro(error, "Não foi possível salvar o orçamento."));
    }
    revalidarPlanejamento();
    return OK;
  });
}

// ── Recorrentes ─────────────────────────────────────────────────
export async function criarRecorrente(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const resp = lerResponsavel(formData, ctx);
    const valor = Math.round(numero(formData, "valor") * 100) / 100;
    const dia = Math.floor(numero(formData, "dia"));
    const descricao = texto(formData, "descricao");
    const categoriaId = texto(formData, "categoriaId");
    const formaPagamentoId = texto(formData, "formaPagamentoId");
    const conta = opcional(formData, "conta");
    if (!resp) return falha("Responsável inválido.");
    // Sem o campo ("Tornar fixo"), quem cadastra é quem paga; fixo individual não tem pagador.
    const pagador = resolverPagador({
      campo: formData.get("pago_por"),
      respType: resp.resp_type,
      tipo: "Despesa",
      membros: ctx.members,
      padrao: ctx.memberId,
    });
    if (!pagador.ok) return falha(pagador.erro);
    if (!descricao || !categoriaId || !formaPagamentoId) return falha("Preencha todos os campos.");
    // Os mesmos limites do banco (migration 0018).
    if (descricao.length > 200) return falha("A descrição pode ter até 200 caracteres.");
    if ((conta?.length ?? 0) > 200) return falha('O campo "Cartão / banco" pode ter até 200 caracteres.');
    if (!(valor > 0)) return falha("Valor inválido.");
    if (valor >= VALOR_MAXIMO) return falha("Valor acima do limite.");
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) return falha("Dia de vencimento inválido.");
    const refErro = await conferirReferenciasDoFixo(supabase, ctx.householdId, categoriaId, formaPagamentoId);
    if (refErro) return falha(refErro);

    const { error } = await supabase.from("recorrentes").insert({
      household_id: ctx.householdId,
      descricao,
      categoria_id: categoriaId,
      forma_pagamento_id: formaPagamentoId,
      valor,
      dia_vencimento: dia,
      conta,
      ...resp,
      pago_por: pagador.valor ?? null,
    });
    if (error) return falha(msgErro(error, "Não foi possível criar o fixo."));
    // A janela deste mês pode já ter começado, e o lançamento automático do dia já rodou: entra agora, não amanhã.
    // Falhar aqui não desfaz o cadastro (a próxima abertura do app tenta de novo).
    await lancarFixosSozinhos();
    revalidarPlanejamento();
    return OK;
  });
}

export async function editarRecorrente(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Fixo inválido.");
    const split = lerSplitEdicao(formData);
    const valor = Math.round(numero(formData, "valor") * 100) / 100;
    const dia = Math.floor(numero(formData, "dia"));
    const descricao = texto(formData, "descricao");
    const categoriaId = texto(formData, "categoriaId");
    const formaPagamentoId = texto(formData, "formaPagamentoId");
    const conta = opcional(formData, "conta");
    if (!split) return falha("Divisão inválida.");
    // O responsável não muda na edição: só o fixo do casal manda splitPct (e "Quem paga"). Campo ausente = não mexe.
    const pagador = resolverPagador({
      campo: formData.get("pago_por"),
      respType: formData.has("splitPct") ? "casal" : "member",
      tipo: "Despesa",
      membros: ctx.members,
      padrao: undefined,
    });
    if (!pagador.ok) return falha(pagador.erro);
    if (!descricao || !categoriaId || !formaPagamentoId) return falha("Preencha todos os campos.");
    // Os mesmos limites do banco (migration 0018).
    if (descricao.length > 200) return falha("A descrição pode ter até 200 caracteres.");
    if ((conta?.length ?? 0) > 200) return falha('O campo "Cartão / banco" pode ter até 200 caracteres.');
    if (!(valor > 0)) return falha("Valor inválido.");
    if (valor >= VALOR_MAXIMO) return falha("Valor acima do limite.");
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) return falha("Dia de vencimento inválido.");
    const refErro = await conferirReferenciasDoFixo(supabase, ctx.householdId, categoriaId, formaPagamentoId);
    if (refErro) return falha(refErro);

    const { data, error } = await supabase
      .from("recorrentes")
      .update({
        descricao,
        categoria_id: categoriaId,
        forma_pagamento_id: formaPagamentoId,
        valor,
        dia_vencimento: dia,
        conta,
        ...split,
        ...(pagador.valor !== undefined ? { pago_por: pagador.valor } : {}),
      })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível salvar o fixo."));
    if (!data?.length) return falha(FIXO_SUMIU);
    revalidarPlanejamento();
    return OK;
  });
}

export async function excluirRecorrente(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Fixo inválido.");
    const { data, error } = await supabase
      .from("recorrentes")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível excluir o fixo."));
    if (!data?.length) return falha(FIXO_SUMIU);
    revalidarPlanejamento();
    return OK;
  });
}

export async function alternarRecorrente(id: string, ativo: boolean): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id) || typeof ativo !== "boolean") return falha("Fixo inválido.");
    const { data, error } = await supabase
      .from("recorrentes")
      .update({ ativo })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível atualizar o fixo."));
    if (!data?.length) return falha(FIXO_SUMIU);
    revalidarPlanejamento();
    return OK;
  });
}

// Categoria opcional de uma provisão: se veio, tem que ser da família (a chave estrangeira aceitaria o uuid de outra).
async function categoriaOpcionalDaFamilia(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  categoriaId: string | null,
): Promise<string | null> {
  if (!categoriaId) return null;
  if (!ehUuid(categoriaId)) return "Categoria inválida.";
  const { data } = await supabase.from("categorias").select("id").eq("id", categoriaId).eq("household_id", householdId).maybeSingle();
  return data ? null : "Categoria inválida.";
}

// O fixo vira lançamento todo mês: categoria e forma têm que ser da família (a chave estrangeira aceitaria
// o uuid de outra, que o RLS esconde mas não impede de referenciar).
async function conferirReferenciasDoFixo(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  categoriaId: string,
  formaPagamentoId: string,
): Promise<string | null> {
  if (!ehUuid(categoriaId) || !ehUuid(formaPagamentoId)) return "Categoria ou forma de pagamento inválida.";
  const [{ data: categoria }, { data: forma }] = await Promise.all([
    supabase.from("categorias").select("id").eq("id", categoriaId).eq("household_id", householdId).maybeSingle(),
    supabase.from("formas_pagamento").select("id").eq("id", formaPagamentoId).eq("household_id", householdId).maybeSingle(),
  ]);
  if (!categoria) return "Categoria inválida.";
  if (!forma) return "Forma de pagamento inválida.";
  return null;
}

// `historico`: os últimos lançamentos dos fixos (historicoDosFixos). Fixo de valor que varia (água, luz) entra com o
// valor do último mês; o resto, com o do cadastro (valorDoProximo).
// `data`: o vencimento do fixo no mês em que ele entra (vencimentoDoFixo).
function linhaLancamento(ctx: HouseholdContext, rec: RecorrenteComForma, data: string, historico: LancamentoDeFixo[]) {
  return {
    household_id: ctx.householdId,
    data,
    descricao: rec.descricao,
    categoria_id: rec.categoria_id,
    forma_pagamento_id: rec.forma_pagamento_id,
    tipo: "Despesa" as const,
    resp_type: rec.resp_type,
    resp_member_id: rec.resp_member_id,
    split_pct: rec.split_pct,
    // Quem paga o fixo paga o lançamento; fixo sem pagador gera lançamento sem pagador (nunca "quem abriu o app").
    ...(rec.pago_por ? { pago_por: rec.pago_por } : {}),
    valor: valorDoProximo(rec.valor, valoresAnteriores(historico, rec.id, data)).valor,
    conta: rec.conta,
    // Conta do fixo (0035): o lançamento do mês entra no saldo dela. O banco garante que ela serve ao fixo.
    ...(rec.conta_id ? { conta_id: rec.conta_id } : {}),
    data_pagamento: data,
    status_pagamento: statusDaFixa(rec.formas_pagamento?.nome, data, hojeSP()),
    recorrente_id: rec.id,
    created_by: ctx.userId,
  };
}

// Lança um recorrente (ou todos os ativos ainda não lançados) no mês.
// Pula os que já têm lançamento no mês (do próprio fixo ou lançado à mão), então é seguro repetir.
async function lancarNoMes(
  recorrenteId: string | null,
  mes: number,
  ano: number,
): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!Number.isInteger(mes) || mes < 1 || mes > 12) return falha("Mês inválido.");
    if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) return falha("Ano inválido.");

    let query = supabase
      .from("recorrentes")
      .select("*, formas_pagamento(nome)")
      .eq("household_id", ctx.householdId)
      .eq("ativo", true);
    if (recorrenteId) query = query.eq("id", recorrenteId);
    const { inicio, fimExclusivo } = rangeDoMes(mes, ano);
    // As três leituras não dependem uma da outra: vão juntas ao banco.
    const [resRec, resDoMes, resPul] = await Promise.all([
      query.returns<RecorrenteComForma[]>(),
      supabase
        .from("lancamentos")
        .select("recorrente_id, descricao, categoria_id, valor")
        .eq("household_id", ctx.householdId)
        .eq("tipo", "Despesa")
        .gte("data", inicio)
        .lt("data", fimExclusivo)
        .returns<{ recorrente_id: string | null; descricao: string; categoria_id: string; valor: number }[]>(),
      recorrenteId
        ? null
        : supabase
            .from("recorrentes_pulados")
            .select("recorrente_id")
            .eq("household_id", ctx.householdId)
            .eq("competencia", inicio)
            .returns<{ recorrente_id: string }[]>(),
    ]);
    const { data: recorrentes, error: erroRec } = resRec;
    if (erroRec) return falha(msgErro(erroRec, "Não foi possível carregar os fixos."));
    const { data: doMes, error: erroJa } = resDoMes;
    if (erroJa) return falha(msgErro(erroJa, "Não foi possível verificar os lançamentos já feitos."));

    const doUsuario = (recorrentes ?? []).filter((r) => fixoEhDoUsuario(r, ctx.memberId));
    // Lançar UM fixo é pedido explícito: só não duplica o dele mesmo. "Lançar todos" também não duplica o que
    // foi lançado à mão e respeita o que a pessoa pulou neste mês (0011).
    let feitos: Set<string>;
    let pulados = new Set<string>();
    if (recorrenteId) {
      feitos = new Set((doMes ?? []).map((l) => l.recorrente_id).filter((id): id is string => !!id));
    } else {
      feitos = fixosJaCobertos(doUsuario, doMes ?? []);
      if (resPul?.error && !ausenteNoBanco(resPul.error)) {
        return falha(msgErro(resPul.error, "Não foi possível verificar os fixos pulados."));
      }
      pulados = new Set((resPul?.data ?? []).map((p) => p.recorrente_id));
    }

    const paraLancar = doUsuario.filter((r) => !feitos.has(r.id) && !pulados.has(r.id));
    const { data: historico, error: erroHist } = await historicoDosFixos(
      supabase,
      ctx.householdId,
      paraLancar.map((r) => ({ recorrente_id: r.id, data: inicio })),
    );
    if (erroHist) return falha(msgErro(erroHist, "Não foi possível ver os últimos valores dos fixos."));
    const rows = paraLancar.map((r) => linhaLancamento(ctx, r, vencimentoDoFixo(r.dia_vencimento, mes, ano), historico ?? []));
    // Um insert por fixo (em paralelo), não um insert só: 23505 = já existe lançamento desse recorrente nesta
    // data, que pode ser um individual do parceiro (o RLS esconde da consulta acima). Pula esse. Outro erro não
    // derruba o lote: os demais seguem.
    let erroDoLote: string | null = null;
    for (const { error } of await Promise.all(rows.map((row) => supabase.from("lancamentos").insert(row)))) {
      if (error && error.code !== "23505") {
        erroDoLote ??= msgErro(error, "Não foi possível lançar o fixo.");
      }
    }
    revalidarPlanejamento(); // as linhas gravadas do lote valem mesmo com falha em outra
    return erroDoLote ? falha(erroDoLote) : OK;
  });
}

export async function lancarRecorrente(id: string, mes: number, ano: number) {
  if (!ehUuid(id)) return falha("Fixo inválido.");
  return lancarNoMes(id, mes, ano);
}

export async function lancarTodosRecorrentes(mes: number, ano: number) {
  return lancarNoMes(null, mes, ano);
}

// ── Fixos que se lançam sozinhos (MOTOR_E_PSICOLOGIA R5) ────────────────────────────────────────────
// Chamada pelo próprio app ao abrir (no máximo uma vez por dia por aparelho), nunca por formulário.
// Idempotente: o índice (recorrente_id, data) impede duplicar, e 23505 de uma corrida entre dois
// aparelhos é só "já existe". Só liga se existir a tabela de pulados (0011): sem ela o "Desfazer" não
// teria como lembrar, e o fixo voltaria a ser lançado. A janela e as exclusões estão em src/lib/fixos.ts; ela
// atravessa a virada do mês, então olha este mês e o seguinte.
// O débito automático lançado antes do vencimento (pelo "Lançar" manual) entrou "A Pagar": vencido, vira "Pago" aqui,
// porque o banco debitou sozinho. Conta em `lancados` (a tela precisa atualizar).
export async function lancarFixosSozinhos(): Promise<{ lancados: number; ativo: boolean; erro: boolean }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { lancados: 0, ativo: false, erro: false };
  const supabase = await createClient();

  const hoje = hojeSP();
  const [ano, mes] = hoje.split("-").map(Number);
  const seguinte = somarMeses({ mes, ano }, 1);
  const { inicio } = rangeDoMes(mes, ano);
  const { inicio: inicioSeguinte, fimExclusivo } = rangeDoMes(seguinte.mes, seguinte.ano);

  const [resFixos, resPulados, resDoMes] = await Promise.all([
    supabase
      .from("recorrentes")
      .select("*, formas_pagamento(nome)")
      .eq("household_id", ctx.householdId)
      .eq("ativo", true)
      .returns<RecorrenteComForma[]>(),
    supabase
      .from("recorrentes_pulados")
      .select("recorrente_id, competencia")
      .eq("household_id", ctx.householdId)
      .in("competencia", [inicio, inicioSeguinte])
      .returns<{ recorrente_id: string; competencia: string }[]>(),
    // Todas as despesas dos dois meses, não só as de fixos: o que foi lançado à mão também cobre o fixo.
    supabase
      .from("lancamentos")
      .select("recorrente_id, descricao, categoria_id, valor, data")
      .eq("household_id", ctx.householdId)
      .eq("tipo", "Despesa")
      .gte("data", inicio)
      .lt("data", fimExclusivo)
      .returns<{ recorrente_id: string | null; descricao: string; categoria_id: string; valor: number; data: string }[]>(),
  ]);
  if (ausenteNoBanco(resPulados.error)) return { lancados: 0, ativo: false, erro: false };
  if (resFixos.error || resPulados.error || resDoMes.error) return { lancados: 0, ativo: true, erro: true };

  const fixos = (resFixos.data ?? []).filter((f) => fixoEhDoUsuario(f, ctx.memberId));
  const doMes = (m: string) => (resDoMes.data ?? []).filter((l) => l.data.startsWith(m));
  const paraLancar = escolherFixosParaLancar({
    fixos,
    jaLancados: (m) => fixosJaCobertos(fixos, doMes(m)),
    pulados: (m) => new Set((resPulados.data ?? []).filter((p) => p.competencia.startsWith(m)).map((p) => p.recorrente_id)),
    hoje,
    memberId: ctx.memberId,
  });

  // Sem o histórico, nada entra (a água com o valor do cadastro, sem aviso, seria pior): tenta na próxima abertura.
  const resHist = await historicoDosFixos(
    supabase,
    ctx.householdId,
    paraLancar.map(({ fixo, vencimento }) => ({ recorrente_id: fixo.id, data: `${vencimento.slice(0, 7)}-01` })),
  );
  if (resHist.error) return { lancados: 0, ativo: true, erro: true };

  const debito = fixos.filter((f) => ehDebitoAutomatico(f.formas_pagamento?.nome));
  // Um fixo que falhe não pode travar os outros todo dia: segue o lote e devolve o erro no fim.
  let lancados = 0;
  let erro = false;
  const [resultados, resDebitados] = await Promise.all([
    Promise.all(
      paraLancar.map(({ fixo, vencimento }) =>
        supabase.from("lancamentos").insert(linhaLancamento(ctx, fixo, vencimento, resHist.data ?? [])),
      ),
    ),
    debito.length
      ? supabase
          .from("lancamentos")
          .update({ status_pagamento: "Pago" })
          .eq("household_id", ctx.householdId)
          .in("recorrente_id", debito.map((f) => f.id))
          .in("forma_pagamento_id", [...new Set(debito.map((f) => f.forma_pagamento_id))])
          .eq("status_pagamento", "A Pagar")
          .is("cartao_id", null)
          .lte("data_pagamento", hoje)
          .select("id")
      : null,
  ]);
  for (const { error } of resultados) {
    if (!error) lancados += 1;
    else if (error.code !== "23505") erro = true;
  }
  if (resDebitados?.error) erro = true;
  lancados += resDebitados?.data?.length ?? 0;
  if (lancados > 0) revalidarPlanejamento();
  return { lancados, ativo: true, erro };
}

// Fixos de despesa e receitas fixas (salário) juntos, numa ida só ao servidor: a pessoa abre o app e tudo do mês já
// está no lugar. Uma que falhe não descarta o resultado da outra: conta como erro.
export async function lancarFixosEReceitasSozinhos(): Promise<{ lancados: number; ativo: boolean; erro: boolean }> {
  const [despesas, receitas] = await Promise.allSettled([lancarFixosSozinhos(), lancarReceitasFixasSozinhas()]);
  const d = despesas.status === "fulfilled" ? despesas.value : { lancados: 0, ativo: false, erro: true };
  const r = receitas.status === "fulfilled" ? receitas.value : { lancados: 0, erro: true };
  return { lancados: d.lancados + r.lancados, ativo: d.ativo, erro: d.erro || r.erro };
}

// "Não vou pagar este fixo neste mês" (botão do Início). Quem lembra o pulo é a própria exclusão
// (excluirLancamento), assim Extrato e Início se comportam igual. Só vale para o que está a pagar e sem
// comprovante: pago pede exclusão consciente pelo Extrato, e o comprovante não se perde por um toque.
export async function desfazerFixoDoMes(lancamentoId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(lancamentoId)) return falha("Lançamento inválido.");
    const { data: lanc } = await supabase
      .from("lancamentos")
      .select("recorrente_id, status_pagamento, anexo_path")
      .eq("id", lancamentoId)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{ recorrente_id: string | null; status_pagamento: string; anexo_path: string | null }>();
    if (!lanc) return falha("Lançamento não encontrado.");
    if (!lanc.recorrente_id) return falha("Este lançamento não veio de um fixo.");
    if (lanc.status_pagamento !== "A Pagar") {
      return falha("Já está pago. Se foi engano, exclua pelo Extrato.");
    }
    if (lanc.anexo_path) {
      return falha("Este lançamento tem comprovante anexado. Exclua pelo Extrato se for isso mesmo.");
    }
    return excluirLancamento(lancamentoId, { soAPagar: true });
  });
}

// ── Provisões ───────────────────────────────────────────────────
export async function criarProvisao(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const resp = lerResponsavel(formData, ctx);
    const valor = numero(formData, "valor");
    const descricao = texto(formData, "descricao");
    const dataPrevista = texto(formData, "dataPrevista");
    if (!resp) return falha("Responsável inválido.");
    if (!descricao || !dataPrevista) return falha("Preencha todos os campos.");
    if (!dataNaFaixa(dataPrevista)) return falha("Informe uma data entre os anos 2000 e 2100.");
    if (!(valor > 0)) return falha("Valor inválido.");
    if (valor >= VALOR_MAXIMO) return falha("Valor acima do limite.");
    if (descricao.length > 200) return falha("A descrição pode ter até 200 caracteres.");
    const categoriaId = opcional(formData, "categoriaId");
    const obs = opcional(formData, "obs");
    if ((obs?.length ?? 0) > 2000) return falha("A observação pode ter até 2000 caracteres.");
    const categoriaErro = await categoriaOpcionalDaFamilia(supabase, ctx.householdId, categoriaId);
    if (categoriaErro) return falha(categoriaErro);

    const { error } = await supabase.from("provisoes").insert({
      household_id: ctx.householdId,
      descricao,
      valor,
      data_prevista: dataPrevista,
      categoria_id: categoriaId,
      obs,
      ...resp,
    });
    if (error) return falha(msgErro(error, "Não foi possível criar a provisão."));
    revalidarPlanejamento();
    return OK;
  });
}

export async function editarProvisao(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Provisão inválida.");
    const split = lerSplitEdicao(formData);
    const valor = numero(formData, "valor");
    const descricao = texto(formData, "descricao");
    const dataPrevista = texto(formData, "dataPrevista");
    if (!split) return falha("Divisão inválida.");
    if (!descricao || !dataPrevista) return falha("Preencha todos os campos.");
    if (!dataNaFaixa(dataPrevista)) return falha("Informe uma data entre os anos 2000 e 2100.");
    if (!(valor > 0)) return falha("Valor inválido.");
    if (valor >= VALOR_MAXIMO) return falha("Valor acima do limite.");
    if (descricao.length > 200) return falha("A descrição pode ter até 200 caracteres.");
    const categoriaId = opcional(formData, "categoriaId");
    const obs = opcional(formData, "obs");
    if ((obs?.length ?? 0) > 2000) return falha("A observação pode ter até 2000 caracteres.");
    const categoriaErro = await categoriaOpcionalDaFamilia(supabase, ctx.householdId, categoriaId);
    if (categoriaErro) return falha(categoriaErro);

    const { data, error } = await supabase
      .from("provisoes")
      .update({
        descricao,
        valor,
        data_prevista: dataPrevista,
        categoria_id: categoriaId,
        obs,
        ...split,
      })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível salvar a provisão."));
    if (!data?.length) return falha(PROVISAO_SUMIU);
    revalidarPlanejamento();
    return OK;
  });
}

export async function marcarProvisaoPaga(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Provisão inválida.");
    const { data, error } = await supabase
      .from("provisoes")
      .update({ status: "Pago" })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível marcar a provisão como paga."));
    if (!data?.length) return falha(PROVISAO_SUMIU);
    revalidarPlanejamento();
    return OK;
  });
}

export async function excluirProvisao(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Provisão inválida.");
    const { data, error } = await supabase
      .from("provisoes")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível excluir a provisão."));
    if (!data?.length) return falha(PROVISAO_SUMIU);
    revalidarPlanejamento();
    return OK;
  });
}

// ── Metas: "A Sobra Vira Meta" (Regra R1/R11) ──────────────────
const emCentavos = (v: number) => Math.round(v * 100) / 100;

// O aporte vira um gasto de categoria Investimento (o banco só aceita tipo Despesa ou Receita; a Sobra cai e a Divisão
// ignora Investimento) e só depois sobe a meta. Se a meta falhar, o lançamento é apagado: o mesmo dinheiro nunca aparece
// guardado na meta e livre na Sobra, e tocar de novo não soma duas vezes.
export async function guardarNaMeta(metaId: string, valorAporte: number): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(metaId)) return falha("Meta inválida.");
    const aporte = emCentavos(Number(valorAporte));
    if (!Number.isFinite(aporte) || aporte <= 0) return falha("Informe um valor de aporte maior que zero.");

    const [resMeta, resCategorias, resFormas] = await Promise.all([
      supabase
        .from("metas")
        .select("id, titulo, valor_atual, resp_type, resp_member_id")
        .eq("id", metaId)
        .eq("household_id", ctx.householdId)
        .maybeSingle<{
          id: string;
          titulo: string;
          valor_atual: number;
          resp_type: "member" | "casal";
          resp_member_id: string | null;
        }>(),
      supabase
        .from("categorias")
        .select("id, nivel1")
        .eq("household_id", ctx.householdId)
        .order("nome")
        .returns<{ id: string; nivel1: string }[]>(),
      supabase
        .from("formas_pagamento")
        .select("id, nome")
        .eq("household_id", ctx.householdId)
        .order("nome")
        .returns<{ id: string; nome: string }[]>(),
    ]);
    if (resMeta.error) return falha(msgErro(resMeta.error, "Não foi possível carregar a meta."));
    const meta = resMeta.data;
    if (!meta) return falha("Meta não encontrada.");
    const categoria = (resCategorias.data ?? []).find((c) => c.nivel1 === "Investimento");
    if (!categoria) return falha("Crie uma categoria de Investimento (Conta → Categorias) para registrar o aporte.");
    const formas = resFormas.data ?? [];
    const forma = formas.find((f) => /pix/i.test(f.nome)) ?? formas[0];
    if (!forma) return falha("Cadastre uma forma de pagamento para registrar o aporte.");

    const hoje = hojeSP();
    const daFamilia = meta.resp_type === "casal" && ctx.members.length > 1;
    const baseLancamento = {
      household_id: ctx.householdId,
      data: hoje,
      data_pagamento: hoje,
      descricao: `Aporte na meta: ${meta.titulo}`.slice(0, 200),
      categoria_id: categoria.id,
      forma_pagamento_id: forma.id,
      tipo: "Despesa" as const,
      valor: aporte,
      status_pagamento: "Pago" as const,
      resp_type: meta.resp_type,
      resp_member_id: meta.resp_type === "casal" ? null : (meta.resp_member_id ?? ctx.memberId),
      split_pct: meta.resp_type === "casal" ? (daFamilia ? 50 : 100) : null,
      pago_por: meta.resp_type === "casal" ? ctx.memberId : null,
      created_by: ctx.userId,
    };
    let { data: lancamento, error: erroLanc } = await supabase
      .from("lancamentos")
      .insert({ ...baseLancamento, meta_id: metaId })
      .select("id")
      .single<{ id: string }>();
    if (erroLanc && ausenteNoBanco(erroLanc)) {
      ({ data: lancamento, error: erroLanc } = await supabase
        .from("lancamentos")
        .insert(baseLancamento)
        .select("id")
        .single<{ id: string }>());
    }
    if (erroLanc || !lancamento) {
      return falha(erroLanc ? msgErro(erroLanc, "Não foi possível registrar o aporte.") : "Não foi possível registrar o aporte.");
    }

    // Só sobe se a meta ainda tem o valor lido: dois aportes ao mesmo tempo não se sobrescrevem (o segundo falha e
    // desfaz o lançamento dele), e meta apagada no meio também conta como falha.
    const { data: atualizada, error: erroMeta } = await supabase
      .from("metas")
      .update({ valor_atual: emCentavos(Number(meta.valor_atual) + aporte) })
      .eq("id", metaId)
      .eq("household_id", ctx.householdId)
      .eq("valor_atual", meta.valor_atual)
      .select("id");
    if (erroMeta || !atualizada?.length) {
      const { error: erroApagar } = await supabase
        .from("lancamentos")
        .delete()
        .eq("id", lancamento.id)
        .eq("household_id", ctx.householdId);
      if (erroApagar) return falha("Não deu para confirmar o que foi gravado. Confira o Extrato antes de tentar de novo.");
      if (erroMeta) return falha(msgErro(erroMeta, "Não foi possível guardar o aporte na meta. Nada foi lançado."));
      return falha("A meta mudou enquanto você guardava. Confira o valor e tente de novo. Nada foi lançado.");
    }

    revalidarPlanejamento();
    return OK;
  });
}
