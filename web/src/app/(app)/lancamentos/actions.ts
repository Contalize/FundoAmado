"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext, type HouseholdContext } from "@/lib/household";
import { caminhoDeVolta } from "@/lib/navegacao";
import { extratoDoMes, hojeSP } from "@/lib/periodo";
import { msgErro } from "@/lib/erros";
import { ausenteNoBanco } from "@/lib/consulta";
import { comContexto, falha, OK, revalidarProjetos, type ActionResult, MSG_SEM_SESSAO } from "@/lib/actions";
import { BUCKET_COMPROVANTES } from "@/lib/comprovantes";
import { resolverPagador } from "@/lib/pagador";
import { ehUuid, numero, opcional, porcentagem, texto } from "@/lib/form";
import { lerAnteriores, type PagamentoAnterior } from "@/lib/pagamento";
import { JANELA_RESTAURAR_MS, montarRestauracao } from "@/lib/restaurar";
import {
  categoriaServeTipo,
  dataNaFaixa,
  ehCredito,
  gerarParcelas,
  statusDaFixa,
  validarLancamento,
  type LancamentoFormInput,
} from "@/lib/lancamentos";
import { regraDaForma } from "@/lib/lancamento-rapido";
import { projetoServeAoEscopo } from "@/lib/projetos";
import { vencimentoDoFixo } from "@/lib/fixos";
import { faturasPossiveis, vencimentoDaCompra, vencimentosDasParcelas } from "@/lib/cartoes";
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

// Projeto ligado ao lançamento: tem de existir para quem lança (a RLS esconde o privado do outro e o de outra família)
// e ter o mesmo escopo do lançamento ("Só meu" × "De todos"). O gatilho guard_projeto_escopo (0004) também recusa; aqui
// a recusa vem antes de gravar e com mensagem clara.
async function conferirProjeto(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  projetoId: string,
  input: LancamentoFormInput,
): Promise<string | null> {
  const { data: projeto } = await supabase
    .from("projetos")
    .select("resp_type, resp_member_id")
    .eq("id", projetoId)
    .eq("household_id", householdId)
    .maybeSingle<{ resp_type: ResponsavelTipo; resp_member_id: string | null }>();
  if (!projeto) return "Projeto inválido.";
  if (!projetoServeAoEscopo(projeto, input.respType, input.respType === "member" ? input.respMemberId : null)) {
    return "Esse projeto é de outro escopo (“Só meu” × “De todos”). Escolha o mesmo do gasto.";
  }
  return null;
}

// Compra no cartão (0028): só gasto, só com a forma Crédito e com um cartão da família. Devolve o fechamento e o
// vencimento do cartão, de onde sai a fatura. Quem confere se o cartão serve ao responsável é o gatilho do banco.
async function conferirCartao(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  cartaoId: string,
  input: LancamentoFormInput,
): Promise<{ erro: string } | { cartao: { dia_fechamento: number; dia_vencimento: number } }> {
  if (input.tipo !== "Despesa") return { erro: "Cartão de crédito é só para gasto." };
  const [{ data: cartao }, { data: forma }] = await Promise.all([
    supabase
      .from("cartoes")
      .select("dia_fechamento, dia_vencimento")
      .eq("id", cartaoId)
      .eq("household_id", householdId)
      .maybeSingle<{ dia_fechamento: number; dia_vencimento: number }>(),
    supabase
      .from("formas_pagamento")
      .select("nome")
      .eq("id", input.formaPagamentoId)
      .eq("household_id", householdId)
      .maybeSingle<{ nome: string }>(),
  ]);
  if (!cartao) return { erro: "Cartão inválido." };
  if (!ehCredito(forma?.nome)) return { erro: "Cartão só com a forma de pagamento Crédito." };
  return { cartao };
}

// O formulário completo e o modal do "+" gravam pelo mesmo caminho: validação, referências da família, cartão e fatura,
// parcelas. Devolve os ids (o "Desfazer" do modal) e a data da 1ª linha (o Extrato do mês, no formulário).
async function gravarNovoLancamento(
  ctx: HouseholdContext,
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: FormData,
  // Fixo que gerou o lançamento (o "+" com "repete todo mês"): liga a linha a ele, como a geração mensal faz.
  recorrenteId?: string,
): Promise<ActionResult & { ids?: string[]; primeiraData?: string }> {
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
  if (projetoId && !ehUuid(projetoId)) return falha("Projeto inválido.");
  const contaId = opcional(formData, "contaId");
  if (contaId && !ehUuid(contaId)) return falha("Conta inválida.");

  // Compra no cartão (0028): o vencimento de cada parcela sai do fechamento e do vencimento do cartão, nunca do
  // formulário. O cartão vai ao banco no mesmo lote da categoria e da forma.
  const cartaoId = opcional(formData, "cartaoId");
  if (cartaoId && !ehUuid(cartaoId)) return falha("Cartão inválido.");
  const [refErro, conferido, projetoErro] = await Promise.all([
    conferirReferencias(supabase, ctx.householdId, input),
    cartaoId ? conferirCartao(supabase, ctx.householdId, cartaoId, input) : null,
    projetoId ? conferirProjeto(supabase, ctx.householdId, projetoId, input) : null,
  ]);
  if (refErro) return falha(refErro);
  if (projetoErro) return falha(projetoErro);
  // Receita não parcela (o form nem mostra o campo); aqui fecha a porta pra quem forjar o POST.
  const parcelas =
    input.tipo === "Receita" ? 1 : Math.max(1, Math.min(48, Math.floor(input.parcelas || 1)));

  let vencimentos: string[] | null = null;
  if (conferido) {
    if ("erro" in conferido) return falha(conferido.erro);
    const { cartao } = conferido;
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
    ...(recorrenteId ? { recorrente_id: recorrenteId } : {}),
  };

  let primeiraData = input.data;
  let ids: string[] = [];
  if (parcelas <= 1) {
    const { data: inseridos, error } = await supabase
      .from("lancamentos")
      .insert({
        ...base,
        data: input.data,
        valor: input.valor,
        // No cartão, a compra fica a pagar até a fatura ser paga.
        data_pagamento: vencimentos?.[0] ?? (input.dataPagamento || input.data),
        status_pagamento: vencimentos ? "A Pagar" : input.statusPagamento,
      })
      .select("id")
      .returns<{ id: string }[]>();
    if (error) return falha(msgErro(error, "Não foi possível salvar o lançamento."));
    ids = (inseridos ?? []).map((l) => l.id);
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
    const { data: inseridos, error } = await supabase.from("lancamentos").insert(rows).select("id").returns<{ id: string }[]>();
    if (error) return falha(msgErro(error, "Não foi possível salvar o lançamento."));
    ids = (inseridos ?? []).map((l) => l.id);
    primeiraData = rows[0].data;
  }

  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
  revalidarProjetos();
  return { ...OK, ids, primeiraData };
}

export async function criarLancamento(
  _prevState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const r = await gravarNovoLancamento(ctx, supabase, formData);
    if (r.error) return falha(r.error);
    redirect(extratoDoMes(r.primeiraData ?? hojeSP()));
  });
}

// Modal do "+": o mesmo caminho do formulário completo (cartão, fatura e parcelas inclusos), com as regras de cada forma
// (lib/lancamento-rapido): o dinheiro sempre tem origem, conta ou cartão, para o saldo e a fatura baterem. Do pedido só
// vem a data (hoje, se não vier; nunca futura); status e vencimento saem daqui: pago na própria data; boleto agendado, a
// pagar no vencimento; débito automático que repete vira fixo (0035) e o lançamento do mês nasce ligado a ele. Não redireciona: a pessoa fica onde estava e os ids
// voltam para o "Desfazer". Receita, e quem está sozinho na família, é sempre de quem lançou.
export async function criarLancamentoRapido(
  formData: FormData,
): Promise<ActionResult & { ids?: string[]; recorrenteId?: string; aviso?: string }> {
  return comContexto(async (ctx, supabase) => {
    const hoje = hojeSP();
    const tipo: TipoLancamento = formData.get("tipo") === "Receita" ? "Receita" : "Despesa";
    formData.set("tipo", tipo);
    const formaId = texto(formData, "formaPagamentoId");
    if (!ehUuid(formaId)) return falha("Forma de pagamento inválida.");
    const contaId = opcional(formData, "contaId");
    // A forma decide o que vale; a conta (se veio) tem de ser da família e estar em uso. As duas leituras vão juntas.
    const [{ data: forma }, resConta] = await Promise.all([
      supabase
        .from("formas_pagamento")
        .select("nome")
        .eq("id", formaId)
        .eq("household_id", ctx.householdId)
        .maybeSingle<{ nome: string }>(),
      contaId && ehUuid(contaId)
        ? supabase
            .from("contas")
            .select("id")
            .eq("id", contaId)
            .eq("household_id", ctx.householdId)
            .eq("arquivada", false)
            .maybeSingle<{ id: string }>()
        : null,
    ]);
    if (!forma) return falha("Forma de pagamento inválida.");
    const regra = regraDaForma(forma.nome, tipo);

    if (regra.origem === "cartao") {
      if (!opcional(formData, "cartaoId")) return falha("Escolha o cartão.");
      formData.delete("contaId");
    } else {
      if (!contaId) return falha(tipo === "Receita" ? "Escolha a conta onde entrou." : "Escolha a conta de onde saiu.");
      if (!resConta?.data) return falha("Conta inválida.");
      formData.delete("cartaoId");
    }

    const emCasal = tipo === "Despesa" && formData.get("respType") === "casal" && ctx.members.length > 1;
    formData.set("respType", emCasal ? "casal" : "member");
    if (emCasal) formData.set("splitPct", "50");
    // Sem o campo é hoje; campo enviado vazio é erro (a pessoa apagou a data).
    const data = formData.has("data") ? texto(formData, "data") : hoje;
    if (!dataNaFaixa(data) || data > hoje) return falha("Informe uma data até hoje.");
    for (const campo of ["pago_por", "fatura", "dataPagamento", "statusPagamento"]) formData.delete(campo);
    if (!regra.podeParcelar) formData.set("parcelas", "1");

    const agendar = regra.podeAgendar && formData.get("agendar") === "1";
    const repetir = regra.podeRepetir && formData.get("repetir") === "1";
    // "Faz parte de…?" é só para o gasto avulso: receita não entra em projeto, e o fixo não guarda projeto (os meses
    // seguintes nasceriam sem ele).
    if (tipo === "Receita" || repetir) formData.delete("projetoId");
    let dia = 0;
    if (agendar) {
      const vencimento = texto(formData, "vencimento");
      if (!dataNaFaixa(vencimento)) return falha("Informe o vencimento.");
      formData.set("data", data);
      formData.set("dataPagamento", vencimento);
      formData.set("statusPagamento", "A Pagar");
    } else if (repetir) {
      dia = Number(formData.get("dia"));
      if (!Number.isInteger(dia) || dia < 1 || dia > 31) return falha("Dia do débito inválido.");
      const [ano, mes] = hoje.split("-").map(Number);
      const vencimento = vencimentoDoFixo(dia, mes, ano);
      formData.set("data", vencimento);
      formData.set("dataPagamento", vencimento);
      formData.set("statusPagamento", statusDaFixa(forma.nome, vencimento, hoje));
    } else {
      formData.set("data", data);
      formData.set("dataPagamento", data);
      formData.set("statusPagamento", "Pago");
    }

    let recorrenteId: string | undefined;
    if (repetir) {
      // O fixo só nasce de um lançamento que passaria: as mesmas regras e referências, antes de gravar qualquer coisa.
      // Nasce pausado e só liga depois do lançamento do mês gravado: a geração automática (outro aparelho, no mesmo
      // instante) não o vê e não lança o mês em dobro.
      const input = parseFormInput(formData, ctx.memberId);
      const erro = validarLancamento(input) ?? (await conferirReferencias(supabase, ctx.householdId, input));
      if (erro) return falha(erro);
      const { data: fixo, error } = await supabase
        .from("recorrentes")
        .insert({
          household_id: ctx.householdId,
          descricao: input.descricao,
          categoria_id: input.categoriaId,
          forma_pagamento_id: input.formaPagamentoId,
          valor: input.valor,
          dia_vencimento: dia,
          resp_type: input.respType,
          resp_member_id: input.respType === "member" ? ctx.memberId : null,
          split_pct: input.respType === "casal" ? input.splitPct : null,
          pago_por: input.respType === "casal" ? ctx.memberId : null,
          conta_id: contaId,
          ativo: false,
        })
        .select("id")
        .single<{ id: string }>();
      if (error?.code === "PGRST204" || error?.code === "42703") {
        return falha("Para repetir todo mês saindo de uma conta, falta a atualização do banco (0035). Lance só este mês por enquanto.");
      }
      if (error || !fixo) return falha(msgErro(error, "Não foi possível criar o fixo."));
      recorrenteId = fixo.id;
    }

    const r = await gravarNovoLancamento(ctx, supabase, formData, recorrenteId);
    if (r.error) {
      // Sem o lançamento do mês, o fixo recém-criado não fica pela metade.
      if (recorrenteId) await supabase.from("recorrentes").delete().eq("id", recorrenteId).eq("household_id", ctx.householdId);
      return falha(r.error);
    }
    if (!recorrenteId) return { ...OK, ids: r.ids ?? [] };
    const { error: erroAtivar } = await supabase
      .from("recorrentes")
      .update({ ativo: true })
      .eq("id", recorrenteId)
      .eq("household_id", ctx.householdId);
    revalidatePath("/orcamento");
    return {
      ...OK,
      ids: r.ids ?? [],
      recorrenteId,
      ...(erroAtivar ? { aviso: "O fixo ficou pausado: ative em Planejamento para repetir todo mês." } : {}),
    };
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
    if (!ehUuid(id)) return falha("Lançamento inválido.");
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
    const projetoId = opcional(formData, "projetoId");
    if (formData.has("projetoId") && projetoId && !ehUuid(projetoId)) return falha("Projeto inválido.");
    const contaId = opcional(formData, "contaId");
    if (contaId && !ehUuid(contaId)) return falha("Conta inválida.");
    const cartaoId = opcional(formData, "cartaoId");
    if (cartaoId && !ehUuid(cartaoId)) return falha("Cartão inválido.");

    const { data: existente } = await supabase
      .from("lancamentos")
      .select("categoria_id, tipo, status_pagamento, data_pagamento, cartao_id")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{
        categoria_id: string;
        tipo: TipoLancamento;
        status_pagamento: StatusPagamento;
        data_pagamento: string | null;
        cartao_id?: string | null;
      }>();
    if (!existente) return falha("Lançamento não encontrado.");
    const [refErro, projetoErro] = await Promise.all([
      conferirReferencias(supabase, ctx.householdId, input, existente),
      formData.has("projetoId") && projetoId ? conferirProjeto(supabase, ctx.householdId, projetoId, input) : null,
    ]);
    if (refErro) return falha(refErro);
    if (projetoErro) return falha(projetoErro);

    // Compra no cartão se paga com a fatura (Cartões): marcar "Pago" aqui baixaria o total sem debitar conta nenhuma.
    if (existente.cartao_id && existente.status_pagamento === "A Pagar" && input.statusPagamento === "Pago") {
      return falha("Compra no cartão se paga pela fatura, em Cartões.");
    }

    // "Já paguei" numa conta a pagar: o formulário traz o vencimento antigo (que pode ser uma data futura) como data de
    // pagamento. Sem a pessoa ter trocado a data, o pagamento é de hoje.
    let dataPagamento = input.dataPagamento || input.data;
    if (existente.status_pagamento === "A Pagar" && input.statusPagamento === "Pago" && dataPagamento === existente.data_pagamento) {
      dataPagamento = hojeSP();
    }
    if (formData.has("cartaoId") && cartaoId) {
      const conferido = await conferirCartao(supabase, ctx.householdId, cartaoId, input);
      if ("erro" in conferido) return falha(conferido.erro);
      // Ir para o cartão (ou trocar de cartão) tira a conta da compra, e a fatura só cobra o que está "A Pagar": gravada
      // como "Pago", ela não debitaria conta nenhuma e o dinheiro sumiria do saldo e da fatura. Reaberta como
      // "A Pagar", a compra entra na fatura nova e a conta que a pagou volta ao saldo.
      if (existente.cartao_id !== cartaoId && input.statusPagamento === "Pago") {
        return falha('Para passar um lançamento para o cartão, marque "A pagar": ele entra na fatura e é pago por ela.');
      }
      // Trocou de cartão ou passou para o cartão: o vencimento é o da fatura em que a compra cai nele.
      if (existente.cartao_id !== cartaoId) {
        dataPagamento = vencimentoDaCompra(input.data, conferido.cartao.dia_fechamento, conferido.cartao.dia_vencimento);
      }
    }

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
        data_pagamento: dataPagamento,
        status_pagamento: input.statusPagamento,
        // Campo ausente = form sem projetos (não mexe); presente e vazio = desliga o vínculo.
        ...(formData.has("projetoId") ? { projeto_id: projetoId } : {}),
        // Mesma regra para a conta (0008): ausente = não mexe; presente e vazio = tira da conta.
        // Compra no cartão não tem conta ligada: o saldo sai ao pagar a fatura. Só se tira a conta ao PASSAR para o cartão
        // (ou trocar de cartão): numa compra que já está no cartão, a conta é a que pagou a fatura (pagar_fatura) e
        // editar a categoria, por exemplo, não pode devolver o dinheiro ao saldo.
        ...(formData.has("cartaoId") && cartaoId
          ? { cartao_id: cartaoId, ...(existente.cartao_id !== cartaoId ? { conta_id: null } : {}) }
          : {
              ...(formData.has("contaId") ? { conta_id: contaId } : {}),
              ...(formData.has("cartaoId") ? { cartao_id: cartaoId } : {}),
            }),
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
  if (!ctx) return falha(MSG_SEM_SESSAO);
  if (!ehUuid(id)) return falha("Lançamento inválido.");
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
  if (!ctx) return falha(MSG_SEM_SESSAO);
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
// a 1ª pagou já não está "A Pagar"). Conta já paga não tem o pagador regravado. Compra no cartão (0028) não se paga uma a
// uma: sai junto com a fatura (pagar_fatura), que é quem tira o dinheiro da conta.
// Devolve também o que foi sobrescrito (data e pagador das contas que estavam "A Pagar"), para o Desfazer.
async function pagar(supabase: Awaited<ReturnType<typeof createClient>>, ctx: HouseholdContext, ids: string[]) {
  const { data: antes, error: erroLeitura } = await supabase
    .from("lancamentos")
    .select("id, data_pagamento, pago_por")
    .in("id", ids)
    .eq("household_id", ctx.householdId)
    .eq("status_pagamento", "A Pagar")
    .is("cartao_id", null)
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
    .is("cartao_id", null)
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
    .is("cartao_id", null)
    .select("id");
  for (const l of resto ?? []) atualizados.add(l.id);
  return { error: erroResto, atualizados };
}

// Várias contas de uma vez (as atrasadas do Início, ou as listadas no Extrato). Só mexe no que é da
// família E está "A Pagar": um id inventado no POST, ou já pago, simplesmente não faz nada.
export async function marcarVariosComoPagos(ids: string[]): Promise<ActionResult & { anteriores?: PagamentoAnterior[] }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return falha(MSG_SEM_SESSAO);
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
  if (!ctx) return falha(MSG_SEM_SESSAO);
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
  if (!ctx) return falha(MSG_SEM_SESSAO);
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
