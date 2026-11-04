"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext, type HouseholdContext } from "@/lib/household";
import { hojeSP } from "@/lib/periodo";
import { msgErro } from "@/lib/erros";
import { ausenteNoBanco } from "@/lib/consulta";
import { comContexto, falha, OK, revalidarProjetos, type ActionResult } from "@/lib/actions";
import { BUCKET_COMPROVANTES } from "@/lib/comprovantes";
import { resolverPagador } from "@/lib/pagador";
import { ehUuid, numero, opcional, porcentagem, texto } from "@/lib/form";
import {
  categoriaServeTipo,
  gerarParcelas,
  validarLancamento,
  type LancamentoFormInput,
} from "@/lib/lancamentos";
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
      // serve ao responsável é o trigger do banco.
      ...(contaId ? { conta_id: contaId } : {}),
    };

    if (parcelas <= 1) {
      const { error } = await supabase.from("lancamentos").insert({
        ...base,
        data: input.data,
        valor: input.valor,
        data_pagamento: input.dataPagamento || input.data,
        status_pagamento: input.statusPagamento,
      });
      if (error) return falha(msgErro(error, "Não foi possível salvar o lançamento."));
    } else {
      const dataCompra = new Date(`${input.data}T12:00:00`);
      const dataPagamentoBase = input.dataPagamento
        ? new Date(`${input.dataPagamento}T12:00:00`)
        : undefined;
      const grupo = crypto.randomUUID();
      const rows = gerarParcelas(input.valor, parcelas, dataCompra, dataPagamentoBase).map((p) => ({
        ...base,
        data: p.data,
        valor: p.valor,
        data_pagamento: p.dataPagamento,
        status_pagamento: "A Pagar" as StatusPagamento,
        parcela_grupo_id: grupo,
        parcela_num: p.parcelaNum,
        parcela_total: p.parcelaTotal,
      }));
      const { error } = await supabase.from("lancamentos").insert(rows);
      if (error) return falha(msgErro(error, "Não foi possível salvar o lançamento."));
    }

    revalidatePath("/dashboard");
    revalidatePath("/lancamentos");
    revalidarProjetos();
    redirect("/lancamentos");
  });
}

export async function editarLancamento(
  id: string,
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
      })
      .eq("id", id)
      .eq("household_id", ctx.householdId);

    if (error) return falha(msgErro(error, "Não foi possível salvar o lançamento."));

    revalidatePath("/dashboard");
    revalidatePath("/lancamentos");
    revalidarProjetos();
    redirect("/lancamentos");
  });
}

// `soAPagar`: o Desfazer do Início só vale para o que ainda está a pagar; se alguém marcou como pago no meio
// do caminho, o delete condicional não apaga nada e avisa (em vez de apagar um pagamento).
export async function excluirLancamento(
  id: string,
  opcoes?: { soAPagar?: boolean },
): Promise<ActionResult> {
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
  return OK;
}

// Marca como pagas as contas `ids` que estão "A Pagar" (só da família). Quem marca é quem pagou: vira o pagador
// das despesas do casal (0020), menos a de um fixo com "quem paga" combinado (água → um, luz → outro), que mantém
// o combinado. Duas gravações de filtros que não se cruzam: a 1ª paga e grava o pagador; a 2ª paga o resto (o que
// a 1ª pagou já não está "A Pagar"). Conta já paga não tem o pagador regravado.
async function pagar(supabase: Awaited<ReturnType<typeof createClient>>, ctx: HouseholdContext, ids: string[]) {
  const pagamento = { status_pagamento: "Pago" as const, data_pagamento: hojeSP() };
  const { error } = await supabase
    .from("lancamentos")
    .update({ ...pagamento, pago_por: ctx.memberId })
    .in("id", ids)
    .eq("household_id", ctx.householdId)
    .eq("status_pagamento", "A Pagar")
    .eq("resp_type", "casal")
    .eq("tipo", "Despesa")
    .or("recorrente_id.is.null,pago_por.is.null");
  if (error) return error;
  return (
    await supabase
      .from("lancamentos")
      .update(pagamento)
      .in("id", ids)
      .eq("household_id", ctx.householdId)
      .eq("status_pagamento", "A Pagar")
  ).error;
}

// Várias contas de uma vez (as atrasadas do Início, ou as listadas no Extrato). Só mexe no que é da
// família E está "A Pagar": um id inventado no POST, ou já pago, simplesmente não faz nada.
export async function marcarVariosComoPagos(ids: string[]): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return falha("Sessão inválida.");
  // Um POST forjado pode mandar qualquer coisa no lugar da lista. E acima do teto avisa, em vez de pagar uma parte
  // e dizer que deu certo.
  if (!Array.isArray(ids)) return falha("Lançamentos inválidos.");
  if (ids.length > 500) return falha("Marque até 500 de cada vez.");
  const validos = ids.filter(ehUuid);
  if (validos.length === 0) return OK;
  const supabase = await createClient();
  // Em lotes: os ids vão na URL da consulta, e 500 uuids (~18 KB) passam do limite do gateway.
  for (let i = 0; i < validos.length; i += 100) {
    const error = await pagar(supabase, ctx, validos.slice(i, i + 100));
    if (error) return falha(msgErro(error, "Não foi possível marcar como pagas. Tente de novo."));
  }
  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
  return OK;
}

export async function marcarComoPago(id: string): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return falha("Sessão inválida.");
  if (!ehUuid(id)) return falha("Lançamento inválido.");
  const supabase = await createClient();
  // Só o que está "A Pagar": um segundo toque (ou o parceiro) não regrava a data de um pagamento já feito.
  // Já estar pago não é erro (zero linhas): o resultado que a pessoa queria já existe.
  const error = await pagar(supabase, ctx, [id]);
  if (error) return falha(msgErro(error, "Não foi possível marcar como pago. Tente de novo."));
  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
  return OK;
}
