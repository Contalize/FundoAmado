"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext, type HouseholdContext } from "@/lib/household";
import { caminhoDeVolta } from "@/lib/navegacao";
import { extratoDoMes, hojeSP } from "@/lib/periodo";
import { msgErro } from "@/lib/erros";
import { ausenteNoBanco } from "@/lib/consulta";
import { comContexto, falha, OK, revalidarProjetos, type ActionResult } from "@/lib/actions";
import { BUCKET_COMPROVANTES } from "@/lib/comprovantes";
import { resolverPagador } from "@/lib/pagador";
import { ehUuid, numero, opcional, porcentagem, texto } from "@/lib/form";
import { lerAnteriores, type PagamentoAnterior } from "@/lib/pagamento";
import { JANELA_RESTAURAR_MS, montarRestauracao } from "@/lib/restaurar";
import {
  categoriaServeTipo,
  gerarParcelas,
  interpretarTextoLivre,
  sugestoesDeCategoria,
  validarLancamento,
  type LancamentoFormInput,
} from "@/lib/lancamentos";
import { faturasPossiveis, vencimentosDasParcelas } from "@/lib/cartoes";
import type { ResponsavelTipo, StatusPagamento, TipoLancamento } from "@/lib/supabase/types";

// Gasto individual é sempre do próprio usuário (memberId vem do contexto, não do form).
// texto()/numero() só nos campos cujo default original já era "" ou 0 — tipo, statusPagamento,
// respType e parcelas têm outro default e ficam com a expressão exata de antes, porque ""
// (campo ausente vs. presente-e-vazio) se comporta diferente em cada helper.
function parseFormInput(formData: FormData, memberId: string): LancamentoFormInput {
  const respType = String(formData.get("respType") ?? "member") as ResponsavelTipo;
  return {
    data: texto(formData, "data"),
    descricao: texto(formData, "descricao"),
    categoriaId: texto(formData, "categoriaId"),
    formaPagamentoId: texto(formData, "formaPagamentoId"),
    tipo: String(formData.get("tipo") ?? "Despesa") as TipoLancamento,
    respType,
    respMemberId: respType === "member" ? memberId : null,
    // porcentagem(): campo presente-e-vazio vira null (validarLancamento barra com "Informe a
    // divisão"), não 0% — um split vazio não pode jogar o gasto inteiro pro outro em silêncio.
    splitPct: respType === "casal" ? porcentagem(formData.get("splitPct") ?? "50") : null,
    valor: numero(formData, "valor"),
    conta: texto(formData, "conta"),
    obs: texto(formData, "obs"),
    fornecedor: texto(formData, "fornecedor"),
    dataPagamento: texto(formData, "dataPagamento"),
    statusPagamento: String(formData.get("statusPagamento") ?? "Pago") as StatusPagamento,
    parcelas: Number(formData.get("parcelas") ?? 1),
  };
}

// A tela só oferece categoria e forma da família e do tipo certos, mas o POST pode mandar
// qualquer id. `existente` (edição) dispensa a checagem de tipo enquanto categoria e tipo não
// mudam: senão um lançamento antigo com categoria fora do tipo nunca mais poderia ser editado.
async function conferirReferencias(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  input: LancamentoFormInput,
  existente?: { categoria_id: string; tipo: TipoLancamento },
): Promise<string | null> {
  const [{ data: categoria }, { data: forma }] = await Promise.all([
    supabase
      .from("categorias")
      .select("nivel1")
      .eq("id", input.categoriaId)
      .eq("household_id", householdId)
      .maybeSingle<{ nivel1: string }>(),
    supabase
      .from("formas_pagamento")
      .select("id")
      .eq("id", input.formaPagamentoId)
      .eq("household_id", householdId)
      .maybeSingle(),
  ]);
  if (!categoria) return "Categoria inválida.";
  if (!forma) return "Forma de pagamento inválida.";

  const inalterado =
    existente?.categoria_id === input.categoriaId && existente.tipo === input.tipo;
  if (!inalterado && !categoriaServeTipo(categoria.nivel1, input.tipo)) {
    return "Essa categoria não serve para esse tipo de lançamento.";
  }
  return null;
}

export async function criarLancamento(
  _prevState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const input = parseFormInput(formData, ctx.memberId);
    const erro = validarLancamento(input);
    if (erro) return falha(erro);
    // Sem o campo, quem lança é quem pagou (troca em "Mais detalhes").
    const pagador = resolverPagador({
      campo: formData.get("pago_por"),
      respType: input.respType,
      tipo: input.tipo,
      membros: ctx.members,
      padrao: ctx.memberId,
    });
    if (!pagador.ok) return falha(pagador.erro);
    const projetoId = opcional(formData, "projetoId");
    const contaId = opcional(formData, "contaId");
    if (contaId && !ehUuid(contaId)) return falha("Conta inválida.");

    const refErro = await conferirReferencias(supabase, ctx.householdId, input);
    if (refErro) return falha(refErro);
    // Receita não parcela (o form nem mostra o campo); aqui fecha a porta pra quem forjar o POST.
    const parcelas =
      input.tipo === "Receita" ? 1 : Math.max(1, Math.min(48, Math.floor(input.parcelas || 1)));

    // Compra no cartão (0028): o vencimento de cada parcela sai do fechamento e do vencimento do cartão, nunca do
    // formulário. Quem confere se o cartão serve ao responsável é o gatilho do banco.
    const cartaoId = opcional(formData, "cartaoId");
    let vencimentos: string[] | null = null;
    if (cartaoId) {
      if (!ehUuid(cartaoId)) return falha("Cartão inválido.");
      if (input.tipo !== "Despesa") return falha("Cartão de crédito é só para gasto.");
      const [{ data: cartao }, { data: forma }] = await Promise.all([
        supabase
          .from("cartoes")
          .select("dia_fechamento, dia_vencimento")
          .eq("id", cartaoId)
          .eq("household_id", ctx.householdId)
          .maybeSingle<{ dia_fechamento: number; dia_vencimento: number }>(),
        supabase
          .from("formas_pagamento")
          .select("nome")
          .eq("id", input.formaPagamentoId)
          .eq("household_id", ctx.householdId)
          .maybeSingle<{ nome: string }>(),
      ]);
      if (!cartao) return falha("Cartão inválido.");
      if (!forma?.nome.toLowerCase().includes("crédito")) return falha("Cartão só com a forma de pagamento Crédito.");
      // A pessoa escolhe a fatura entre as três que a tela oferece (a do fechamento no meio); qualquer outro valor
      // vira a do fechamento. A 1ª parcela cai nela e as demais nas faturas seguintes.
      const possiveis = faturasPossiveis(input.data, cartao.dia_fechamento, cartao.dia_vencimento);
      const pedida = texto(formData, "fatura");
      vencimentos = vencimentosDasParcelas(
        possiveis.includes(pedida) ? pedida : possiveis[1],
        parcelas,
        cartao.dia_vencimento,
      );
    }

    const base = {
      household_id: ctx.householdId,
      descricao: input.descricao,
      categoria_id: input.categoriaId,
      forma_pagamento_id: input.formaPagamentoId,
      tipo: input.tipo,
      resp_type: input.respType,
      resp_member_id: input.respType === "member" ? input.respMemberId : null,
      split_pct: input.respType === "casal" ? input.splitPct : null,
      // As parcelas saem desta base: todas com o mesmo pagador.
      pago_por: pagador.valor ?? null,
      conta: input.conta || null,
      obs: input.obs || null,
      fornecedor: input.fornecedor || null,
      created_by: ctx.userId,
      // Só quando há projeto: sem ele o insert não depende da coluna (0004).
      ...(projetoId ? { projeto_id: projetoId } : {}),
      // Idem: sem conta escolhida o insert não depende da coluna (0008). Quem confere se a conta
      // serve ao responsável é o trigger do banco. Compra no cartão não tem conta: ela entra ao pagar a fatura.
      ...(contaId && !cartaoId ? { conta_id: contaId } : {}),
      ...(cartaoId ? { cartao_id: cartaoId } : {}),
    };

    let primeiraData = input.data;
    if (parcelas <= 1) {
      const { error } = await supabase.from("lancamentos").insert({
        ...base,
        data: input.data,
        valor: input.valor,
        // No cartão, a compra fica a pagar até a fatura ser paga.
        data_pagamento: vencimentos?.[0] ?? (input.dataPagamento || input.data),
        status_pagamento: vencimentos ? "A Pagar" : input.statusPagamento,
      });
      if (error) return falha(msgErro(error, "Não foi possível salvar o lançamento."));
    } else {
      const dataCompra = new Date(`${input.data}T12:00:00`);
      const dataPagamentoBase = input.dataPagamento
        ? new Date(`${input.dataPagamento}T12:00:00`)
        : undefined;
      const grupo = crypto.randomUUID();
      const rows = gerarParcelas(input.valor, parcelas, dataCompra, dataPagamentoBase).map((p, i) => ({
        ...base,
        data: p.data,
        valor: p.valor,
        data_pagamento: vencimentos?.[i] ?? p.dataPagamento,
        status_pagamento: "A Pagar" as StatusPagamento,
        parcela_grupo_id: grupo,
        parcela_num: p.parcelaNum,
        parcela_total: p.parcelaTotal,
      }));
      const { error } = await supabase.from("lancamentos").insert(rows);
      if (error) return falha(msgErro(error, "Não foi possível salvar o lançamento."));
      primeiraData = rows[0].data;
    }

    revalidatePath("/dashboard");
    revalidatePath("/lancamentos");
    revalidarProjetos();
    redirect(extratoDoMes(primeiraData));
  });
}

// `voltar`: de onde a edição foi aberta (Divisão, Início, Projeto). Conferido contra uma lista fechada de destinos, porque
// a action é chamável por qualquer cliente; fora dela, vale o Extrato do mês do lançamento.
export async function editarLancamento(
  id: string,
  voltar: string | undefined,
  _prevState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const input = parseFormInput(formData, ctx.memberId);
    const erro = validarLancamento(input);
    if (erro) return falha(erro);
    // Sem o campo, o pagador gravado fica. Virou individual ou receita: sai (o banco recusa pagador em individual).
    const pagador = resolverPagador({
      campo: formData.get("pago_por"),
      respType: input.respType,
      tipo: input.tipo,
      membros: ctx.members,
      padrao: undefined,
    });
    if (!pagador.ok) return falha(pagador.erro);
    const contaId = opcional(formData, "contaId");
    if (contaId && !ehUuid(contaId)) return falha("Conta inválida.");
    const cartaoId = opcional(formData, "cartaoId");
    if (cartaoId && !ehUuid(cartaoId)) return falha("Cartão inválido.");

    const { data: existente } = await supabase
      .from("lancamentos")
      .select("categoria_id, tipo")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{ categoria_id: string; tipo: TipoLancamento }>();
    if (!existente) return falha("Lançamento não encontrado.");
    const refErro = await conferirReferencias(supabase, ctx.householdId, input, existente);
    if (refErro) return falha(refErro);

    const { error } = await supabase
      .from("lancamentos")
      .update({
        data: input.data,
        descricao: input.descricao,
        categoria_id: input.categoriaId,
        forma_pagamento_id: input.formaPagamentoId,
        tipo: input.tipo,
        resp_type: input.respType,
        resp_member_id: input.respType === "member" ? input.respMemberId : null,
        split_pct: input.respType === "casal" ? input.splitPct : null,
        ...(pagador.valor !== undefined ? { pago_por: pagador.valor } : {}),
        valor: input.valor,
        conta: input.conta || null,
        obs: input.obs || null,
        fornecedor: input.fornecedor || null,
        data_pagamento: input.dataPagamento || input.data,
        status_pagamento: input.statusPagamento,
        // Campo ausente = form sem projetos (não mexe); presente e vazio = desliga o vínculo.
        ...(formData.has("projetoId") ? { projeto_id: opcional(formData, "projetoId") } : {}),
        // Mesma regra para a conta (0008): ausente = não mexe; presente e vazio = tira da conta.
        ...(formData.has("contaId") ? { conta_id: contaId } : {}),
        // E para o cartão (0028): o formulário só manda o campo quando a família tem cartão; o gatilho confere o escopo.
        ...(formData.has("cartaoId") ? { cartao_id: cartaoId } : {}),
      })
      .eq("id", id)
      .eq("household_id", ctx.householdId);

    if (error) return falha(msgErro(error, "Não foi possível salvar o lançamento."));

    revalidatePath("/dashboard");
    revalidatePath("/lancamentos");
    revalidarProjetos();
    redirect(caminhoDeVolta(voltar) ?? extratoDoMes(input.data));
  });
}

// `soAPagar`: o Desfazer do Início só vale para o que ainda está a pagar; se alguém marcou como pago no meio
// do caminho, o delete condicional não apaga nada e avisa (em vez de apagar um pagamento).
export async function excluirLancamento(
  id: string,
  opcoes?: { soAPagar?: boolean },
): Promise<ActionResult & { auditoriaId?: number }> {
  const ctx = await getHouseholdContext();
  if (!ctx || !ehUuid(id)) return falha("Sessão inválida.");
  const supabase = await createClient();

  // Lê antes: lançamento que veio de um fixo precisa LEMBRAR o pulo do mês, senão o app o lança de novo na
  // próxima abertura (também vale para o débito automático, que nem tem botão Desfazer). O pulo vem primeiro:
  // se a exclusão falhar depois, sobra só um lembrete inofensivo e o lançamento continua lá.
  const { data: lanc, error: erroLeitura } = await supabase
    .from("lancamentos")
    .select("recorrente_id, data, status_pagamento")
    .eq("id", id)
    .eq("household_id", ctx.householdId)
    .maybeSingle<{ recorrente_id: string | null; data: string; status_pagamento: string }>();
  if (erroLeitura) return falha("Não foi possível excluir: falha ao ler o lançamento.");
  if (!lanc) return falha("Lançamento não encontrado.");
  if (opcoes?.soAPagar === true && lanc.status_pagamento && lanc.status_pagamento !== "A Pagar") {
    return falha("O lançamento mudou antes de ser excluído (já foi pago?). Nada foi apagado.");
  }
  if (lanc.recorrente_id) {
    const { error: erroPulo } = await supabase.from("recorrentes_pulados").insert({
      recorrente_id: lanc.recorrente_id,
      household_id: ctx.householdId,
      competencia: `${lanc.data.slice(0, 7)}-01`,
      created_by: ctx.userId,
    });
    // 23505: já estava pulado. Tabela ausente (antes da 0011): o lançamento automático também está desligado.
    if (erroPulo && erroPulo.code !== "23505" && !ausenteNoBanco(erroPulo)) {
      return falha(msgErro(erroPulo, "Não foi possível excluir: falha ao lembrar o fixo."));
    }
  }

  // O comprovante é um arquivo no Storage e a regra de acesso a ele depende de o lançamento EXISTIR
  // (e estar visível): por isso o arquivo sai ANTES da linha. Se a ordem fosse a inversa, o remove
  // não acharia nada e o arquivo ficaria para sempre. Lista a pasta inteira (e não só anexo_path)
  // para levar junto qualquer envio que não chegou a ser registrado.
  // Minúsculas: o uuid vale nos dois casos para o Postgres, mas o caminho no Storage é sempre minúsculo.
  const pasta = `${ctx.householdId}/${id.toLowerCase()}`;
  const { data: arquivos, error: erroLista } = await supabase.storage.from(BUCKET_COMPROVANTES).list(pasta);
  if (erroLista) return falha("Não foi possível excluir: falha ao verificar o comprovante.");
  if (arquivos && arquivos.length > 0) {
    const { error: erroRemover } = await supabase.storage
      .from(BUCKET_COMPROVANTES)
      .remove(arquivos.map((a) => `${pasta}/${a.name}`));
    // Melhor não excluir do que deixar um arquivo solto e inalcançável.
    if (erroRemover) return falha("Não foi possível excluir: falha ao apagar o comprovante.");
  }

  let exclusao = supabase.from("lancamentos").delete().eq("id", id).eq("household_id", ctx.householdId);
  if (opcoes?.soAPagar === true) exclusao = exclusao.eq("status_pagamento", "A Pagar");
  const { data: apagados, error } = await exclusao.select("id");
  if (error) return falha(msgErro(error, "Não foi possível excluir o lançamento."));
  if (opcoes?.soAPagar === true && (apagados?.length ?? 0) === 0) {
    return falha("O lançamento mudou antes de ser excluído (já foi pago?). Nada foi apagado.");
  }
  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
  revalidarProjetos();
  // O gatilho da auditoria (0010) guardou a linha inteira na mesma transação do delete: é o que o Desfazer restaura.
  // Sem o registro (tabela ausente, erro), a exclusão vale do mesmo jeito, só sem Desfazer.
  const { data: registro } = await supabase
    .from("auditoria")
    .select("id")
    .eq("household_id", ctx.householdId)
    .eq("tabela", "lancamentos")
    .eq("acao", "DELETE")
    .eq("registro_id", id.toLowerCase())
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle<{ id: number }>();
  return { ...OK, auditoriaId: registro?.id };
}

// Desfaz a exclusão logo depois dela: devolve a linha que a auditoria guardou. Só quem excluiu, só na janela curta e só
// na própria família; as colunas vêm de uma lista fechada (lib/restaurar.ts). O comprovante não volta (o arquivo foi
// apagado antes). Só o autor restaura: o banco exige que quem grava seja o autor (0017).
export async function restaurarLancamento(auditoriaId: number): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return falha("Sessão inválida.");
  if (!Number.isSafeInteger(auditoriaId) || auditoriaId <= 0) return falha("Exclusão inválida.");
  const supabase = await createClient();
  const { data: registro, error: erroLeitura } = await supabase
    .from("auditoria")
    .select("em, ator_id, antes")
    .eq("id", auditoriaId)
    .eq("household_id", ctx.householdId)
    .eq("tabela", "lancamentos")
    .eq("acao", "DELETE")
    .maybeSingle<{ em: string; ator_id: string | null; antes: unknown }>();
  if (erroLeitura) return falha("Não foi possível desfazer: falha ao ler o histórico.");
  if (!registro) return falha("Não encontrei essa exclusão para desfazer.");
  if (registro.ator_id !== ctx.userId) return falha("Só quem excluiu pode desfazer.");
  // `!(<=)` e não `>`: uma data ilegível (NaN) tem de recusar, não passar.
  if (!(Date.now() - new Date(registro.em).getTime() <= JANELA_RESTAURAR_MS)) {
    return falha("Passou o tempo de desfazer. Lance de novo.");
  }
  const autor = (registro.antes as { created_by?: unknown } | null)?.created_by;
  if (autor !== undefined && autor !== null && autor !== ctx.userId) {
    return falha("Só o autor do lançamento pode restaurá-lo.");
  }
  const linha = montarRestauracao(registro.antes, ctx.userId);
  if (!linha || linha.household_id !== ctx.householdId) return falha("Não dá para restaurar este lançamento.");

  const { error } = await supabase.from("lancamentos").insert(linha);
  if (error) {
    // 23505: o fixo já foi lançado de novo ou o extrato foi importado outra vez depois da exclusão.
    if (error.code === "23505") return falha("Já existe um lançamento igual a este. Confira o Extrato.");
    return falha(msgErro(error, "Não foi possível restaurar o lançamento."));
  }
  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
  revalidarProjetos();
  return OK;
}

// Marca como pagas as contas `ids` que estão "A Pagar" (só da família). Quem marca é quem pagou: vira o pagador
// das despesas do casal (0020), menos a de um fixo com "quem paga" combinado (água → um, luz → outro), que mantém
// o combinado. Duas gravações de filtros que não se cruzam: a 1ª paga e grava o pagador; a 2ª paga o resto (o que
// a 1ª pagou já não está "A Pagar"). Conta já paga não tem o pagador regravado.
// Devolve também o que foi sobrescrito (data e pagador das contas que estavam "A Pagar"), para o Desfazer.
async function pagar(supabase: Awaited<ReturnType<typeof createClient>>, ctx: HouseholdContext, ids: string[]) {
  const { data: antes, error: erroLeitura } = await supabase
    .from("lancamentos")
    .select("id, data_pagamento, pago_por")
    .in("id", ids)
    .eq("household_id", ctx.householdId)
    .eq("status_pagamento", "A Pagar")
    .returns<{ id: string; data_pagamento: string | null; pago_por?: string | null }[]>();
  if (erroLeitura) return { error: erroLeitura, anteriores: [] as PagamentoAnterior[] };
  const anteriores: PagamentoAnterior[] = (antes ?? []).map((l) => ({
    id: l.id,
    data_pagamento: l.data_pagamento,
    pago_por: l.pago_por ?? null,
  }));
  const { error, atualizados } = await gravarPagamento(supabase, ctx, ids);
  // Só entra no Desfazer o que ESTE toque pagou: se outra pessoa pagou a mesma conta no meio, o Desfazer não a reabre.
  return { error, anteriores: anteriores.filter((a) => atualizados.has(a.id)) };
}

async function gravarPagamento(supabase: Awaited<ReturnType<typeof createClient>>, ctx: HouseholdContext, ids: string[]) {
  const pagamento = { status_pagamento: "Pago" as const, data_pagamento: hojeSP() };
  const { data: primeira, error } = await supabase
    .from("lancamentos")
    .update({ ...pagamento, pago_por: ctx.memberId })
    .in("id", ids)
    .eq("household_id", ctx.householdId)
    .eq("status_pagamento", "A Pagar")
    .eq("resp_type", "casal")
    .eq("tipo", "Despesa")
    .or("recorrente_id.is.null,pago_por.is.null")
    .select("id");
  const atualizados = new Set((primeira ?? []).map((l) => l.id));
  if (error) return { error, atualizados };
  const { data: resto, error: erroResto } = await supabase
    .from("lancamentos")
    .update(pagamento)
    .in("id", ids)
    .eq("household_id", ctx.householdId)
    .eq("status_pagamento", "A Pagar")
    .select("id");
  for (const l of resto ?? []) atualizados.add(l.id);
  return { error: erroResto, atualizados };
}

// Várias contas de uma vez (as atrasadas do Início, ou as listadas no Extrato). Só mexe no que é da
// família E está "A Pagar": um id inventado no POST, ou já pago, simplesmente não faz nada.
export async function marcarVariosComoPagos(ids: string[]): Promise<ActionResult & { anteriores?: PagamentoAnterior[] }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return falha("Sessão inválida.");
  // Um POST forjado pode mandar qualquer coisa no lugar da lista. E acima do teto avisa, em vez de pagar uma parte
  // e dizer que deu certo.
  if (!Array.isArray(ids)) return falha("Lançamentos inválidos.");
  if (ids.length > 500) return falha("Marque até 500 de cada vez.");
  const validos = ids.filter(ehUuid);
  if (validos.length === 0) return OK;
  const supabase = await createClient();
  const anteriores: PagamentoAnterior[] = [];
  // Em lotes: os ids vão na URL da consulta, e 500 uuids (~18 KB) passam do limite do gateway.
  for (let i = 0; i < validos.length; i += 100) {
    const lote = await pagar(supabase, ctx, validos.slice(i, i + 100));
    anteriores.push(...lote.anteriores);
    // Falha no meio: o que já foi pago volta junto, para a pessoa poder desfazer.
    if (lote.error) return { ...falha(msgErro(lote.error, "Não foi possível marcar como pagas. Tente de novo.")), anteriores };
  }
  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
  return { ...OK, anteriores };
}

// Desfaz "Marcar pago": devolve a conta a "A Pagar" com a data e o pagador de antes. Só mexe no que está "Pago" e
// é da família E foi pago hoje (o Desfazer dura segundos: um POST forjado não reabre pagamento antigo); o que veio do
// cliente é conferido por lerAnteriores.
export async function desfazerPagamentos(anteriores: PagamentoAnterior[]): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return falha("Sessão inválida.");
  const lista = lerAnteriores(anteriores, ctx.members.map((m) => m.id));
  if (!lista) return falha("Pagamentos inválidos.");
  const supabase = await createClient();
  // Um update por combinação de data e pagador (no lote, quase sempre são poucas).
  const grupos = new Map<string, { data: string | null; por: string | null; ids: string[] }>();
  for (const a of lista) {
    const chave = `${a.data_pagamento}|${a.pago_por}`;
    const g = grupos.get(chave) ?? { data: a.data_pagamento, por: a.pago_por, ids: [] };
    g.ids.push(a.id);
    grupos.set(chave, g);
  }
  const hoje = hojeSP();
  let reabertas = 0;
  for (const g of grupos.values()) {
    for (let i = 0; i < g.ids.length; i += 100) {
      const { data, error } = await supabase
        .from("lancamentos")
        .update({ status_pagamento: "A Pagar", data_pagamento: g.data, pago_por: g.por })
        .in("id", g.ids.slice(i, i + 100))
        .eq("household_id", ctx.householdId)
        .eq("status_pagamento", "Pago")
        .eq("data_pagamento", hoje)
        .select("id");
      reabertas += data?.length ?? 0;
      if (error) {
        revalidatePath("/dashboard");
        revalidatePath("/lancamentos");
        return falha(msgErro(error, "Não foi possível desfazer tudo. Confira o Extrato."));
      }
    }
  }
  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
  // Zero ou poucas linhas: alguém mexeu na conta depois do pagamento. Não diz "desfeito" sem ter desfeito.
  if (reabertas < lista.length) return falha("Algumas contas já tinham mudado e não foram reabertas. Confira o Extrato.");
  return OK;
}

export async function marcarComoPago(id: string): Promise<ActionResult & { anteriores?: PagamentoAnterior[] }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return falha("Sessão inválida.");
  if (!ehUuid(id)) return falha("Lançamento inválido.");
  const supabase = await createClient();
  // Só o que está "A Pagar": um segundo toque (ou o parceiro) não regrava a data de um pagamento já feito.
  // Já estar pago não é erro (zero linhas): o resultado que a pessoa queria já existe.
  const { error, anteriores } = await pagar(supabase, ctx, [id]);
  if (error) return falha(msgErro(error, "Não foi possível marcar como pago. Tente de novo."));
  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
  return { ...OK, anteriores };
}

// Quick Add em linha única ("Padaria 45,90", "Mercado 120 pix"): interpreta descrição, valor, categoria e forma,
// aplica Smart Defaults (hoje, quem pagou = logado, divisão = casal) e salva direto com 1 toque / Enter.
export async function criarLancamentoRapido(
  entradaBruta: string,
  opcoes?: { pagoPorId?: string; respType?: ResponsavelTipo },
): Promise<ActionResult & { id?: string; descricao?: string; valor?: number }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return falha("Sessão inválida.");
  const textoLimpo = entradaBruta.trim();
  if (!textoLimpo) return falha("Digite a descrição e o valor (ex.: Padaria 45,90).");

  const supabase = await createClient();
  const [{ data: categorias }, { data: formas }, { data: recentes }] = await Promise.all([
    supabase
      .from("categorias")
      .select("id, nome, nivel1")
      .eq("household_id", ctx.householdId)
      .returns<{ id: string; nome: string; nivel1: string }[]>(),
    supabase
      .from("formas_pagamento")
      .select("id, nome")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<{ id: string; nome: string }[]>(),
    supabase
      .from("lancamentos")
      .select("descricao, categoria_id, forma_pagamento_id, valor, tipo")
      .eq("household_id", ctx.householdId)
      .order("created_at", { ascending: false })
      .limit(300)
      .returns<{ descricao: string; categoria_id: string; forma_pagamento_id: string; valor: number; tipo: TipoLancamento }[]>(),
  ]);

  const sugestoes = sugestoesDeCategoria(recentes ?? []);
  const r = interpretarTextoLivre(textoLimpo, {
    formas: formas ?? [],
    categorias: categorias ?? [],
    porDescricao: sugestoes.porDescricao,
    tipo: "Despesa",
  });

  const descricao = r.descricao || "Gasto rápido";
  // Se não digitou valor mas já lançou essa descrição antes ("Luz", "Uber"), usa o último valor pago.
  const ultimoDestaDescricao = (recentes ?? []).find(
    (l) => l.descricao.toLowerCase() === descricao.toLowerCase() && l.valor > 0,
  );
  const valor = r.valor ?? ultimoDestaDescricao?.valor ?? null;
  if (!valor || valor <= 0) {
    return falha("Informe o valor (ex.: Padaria 45,90).");
  }

  const catsDespesa = (categorias ?? []).filter((c) => categoriaServeTipo(c.nivel1, "Despesa"));
  const categoriaId = r.categoriaId ?? sugestoes.frequentes.Despesa[0] ?? catsDespesa[0]?.id;
  const formaPagamentoId =
    r.formaPagamentoId ??
    ultimoDestaDescricao?.forma_pagamento_id ??
    (formas ?? []).find((f) => f.nome.toLowerCase().includes("pix"))?.id ??
    formas?.[0]?.id;

  if (!categoriaId || !formaPagamentoId) {
    return falha("Cadastre ao menos uma categoria e forma de pagamento.");
  }

  const hoje = hojeSP();
  const ehCasal = (opcoes?.respType ?? (ctx.members.length > 1 ? "casal" : "member")) === "casal" && ctx.members.length > 1;
  const pagadorId =
    opcoes?.pagoPorId && ctx.members.some((m) => m.id === opcoes.pagoPorId) ? opcoes.pagoPorId : ctx.memberId;

  const { data: criado, error } = await supabase
    .from("lancamentos")
    .insert({
      household_id: ctx.householdId,
      data: hoje,
      data_pagamento: hoje,
      descricao: descricao.slice(0, 200),
      categoria_id: categoriaId,
      forma_pagamento_id: formaPagamentoId,
      tipo: "Despesa",
      resp_type: ehCasal ? "casal" : "member",
      resp_member_id: ehCasal ? null : ctx.memberId,
      split_pct: ehCasal ? 50 : null,
      pago_por: ehCasal ? pagadorId : null,
      valor: Math.round(valor * 100) / 100,
      status_pagamento: "Pago",
      created_by: ctx.userId,
    })
    .select("id")
    .single<{ id: string }>();

  if (error || !criado) return falha(msgErro(error, "Não foi possível salvar o lançamento rápido."));
  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
  return { ...OK, id: criado.id, descricao, valor };
}
