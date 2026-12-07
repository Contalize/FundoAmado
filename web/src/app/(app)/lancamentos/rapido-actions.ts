"use server";

import { revalidatePath } from "next/cache";
import { falha, OK, type ActionResult, MSG_SEM_SESSAO } from "@/lib/actions";
import { msgErro } from "@/lib/erros";
import { getHouseholdContext } from "@/lib/household";
import {
  categoriaServeTipo,
  ehCredito,
  interpretarTextoLivre,
  normalizarDescricao,
  sugestoesDeCategoria,
  validarLancamento,
} from "@/lib/lancamentos";
import { numeroBR } from "@/lib/form";
import { hojeSP } from "@/lib/periodo";
import { createClient } from "@/lib/supabase/server";
import type { Categoria, FormaPagamento, Lancamento, TipoLancamento } from "@/lib/supabase/types";

export interface ResultadoLancamentoRapido extends ActionResult {
  id?: string;
  descricao?: string;
  valor?: number;
  categoria?: string;
  // Recusado por ser compra no crédito: o modal oferece o formulário completo (que lança na fatura).
  detalhar?: boolean;
}

// Valor do campo "Quanto?": só "45,90", "45.90", "1.234,56" ou "1234"; até 2 casas. Outra forma não é adivinhada.
const VALOR_DO_CAMPO = /^([1-9]\d{0,2}(\.\d{3})+|\d+)(,\d{1,2})?$|^\d+\.\d{1,2}$/;

// Quick Add em linha única ("Padaria 45,90", "Uber 24,50 pix"; com tipo "Receita": "Salário 5000"): interpreta descrição, valor, categoria e forma
// de pagamento pelo histórico da família, aplica Smart Defaults (hoje, pago por mim, divisão padrão do casal)
// e grava em 1 toque, devolvendo o ID para o botão "Desfazer" no Toast.
export async function lancarGastoRapidoTextoLivre(
  entradaBruta: string,
  tipoBruto: TipoLancamento = "Despesa",
  escopoBruto: "casal" | "meu" = "meu",
  // Valor do campo próprio: quando vem, vale ele e nenhum número da descrição (sem ele, o texto ainda traz o valor).
  valorBruto?: string,
): Promise<ResultadoLancamentoRapido> {
  const tipo: TipoLancamento = tipoBruto === "Receita" ? "Receita" : "Despesa";
  const ctx = await getHouseholdContext();
  if (!ctx) return falha(MSG_SEM_SESSAO);
  const entrada = typeof entradaBruta === "string" ? entradaBruta.trim().slice(0, 300) : "";
  const valorCampo = typeof valorBruto === "string" ? valorBruto.trim() : "";
  if (valorCampo && !VALOR_DO_CAMPO.test(valorCampo)) return falha("Valor inválido. Use só números, ex.: 45,90.");
  if (!entrada && !valorCampo) return falha("Digite a descrição e o valor (ex.: Padaria 45,90).");

  const supabase = await createClient();
  const [resCategorias, resFormas, resRecentes] = await Promise.all([
    supabase
      .from("categorias")
      .select("id, household_id, nome, nivel1, nivel2")
      .eq("household_id", ctx.householdId)
      .returns<Categoria[]>(),
    supabase
      .from("formas_pagamento")
      .select("id, household_id, nome")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<FormaPagamento[]>(),
    supabase
      .from("lancamentos")
      .select("descricao, categoria_id, forma_pagamento_id, tipo, valor")
      .eq("household_id", ctx.householdId)
      .order("created_at", { ascending: false })
      .limit(300)
      .returns<Pick<Lancamento, "descricao" | "categoria_id" | "forma_pagamento_id" | "tipo" | "valor">[]>(),
  ]);
  // Falha de leitura não pode virar "cadastre uma categoria" nem um lançamento com a categoria errada.
  const erroLeitura = resCategorias.error ?? resFormas.error ?? resRecentes.error;
  if (erroLeitura) return falha(msgErro(erroLeitura, "Não foi possível salvar o lançamento rápido."));
  const categorias = resCategorias.data;
  const formas = resFormas.data;
  const recentes = resRecentes.data;

  const catsDoTipo = (categorias ?? []).filter((c) => categoriaServeTipo(c.nivel1, tipo));
  const listaFormas = formas ?? [];
  if (catsDoTipo.length === 0 || listaFormas.length === 0) {
    return falha("Cadastre ao menos uma categoria e forma de pagamento.");
  }

  const sugestoes = sugestoesDeCategoria(recentes ?? []);
  const interpretado = interpretarTextoLivre(entrada, {
    formas: listaFormas,
    categorias: catsDoTipo,
    porDescricao: sugestoes.porDescricao,
    tipo,
    semValor: !!valorCampo,
  });
  // Crédito escrito na hora ("Jantar cartão de crédito") precisa de cartão e fatura: só o formulário completo faz.
  const formaDigitada = listaFormas.find((f) => f.id === interpretado.formaPagamentoId);
  if (tipo === "Despesa" && ehCredito(formaDigitada?.nome)) {
    return { ...falha("Compra no cartão de crédito vai pela fatura: use Detalhar."), detalhar: true };
  }

  const descricao = interpretado.descricao || (tipo === "Receita" ? "Receita" : "Gasto rápido");
  const descChave = normalizarDescricao(descricao);
  const ultimoMesmaDesc = (recentes ?? []).find(
    (l) => l.tipo === tipo && normalizarDescricao(l.descricao) === descChave,
  );

  // Se não digitou valor mas o item já existe no histórico (ex.: "Luz"), sugere o último valor pago.
  const bruto = valorCampo ? numeroBR(valorCampo) : (interpretado.valor ?? ultimoMesmaDesc?.valor ?? null);
  if (!bruto || bruto <= 0) {
    return falha("Digite o valor (ex.: 45,90).");
  }
  const valor = Math.round(bruto * 100) / 100;

  const categoriaId =
    interpretado.categoriaId ??
    sugestoes.frequentes[tipo].find((id) => catsDoTipo.some((c) => c.id === id)) ??
    catsDoTipo[0].id;

  // Sem forma escrita, o padrão nunca é crédito: o rápido grava "Pago" hoje, sem cartão nem fatura.
  const formasSemCredito = listaFormas.filter((f) => !ehCredito(f.nome));
  const formaPagamentoId =
    interpretado.formaPagamentoId ??
    (ultimoMesmaDesc && formasSemCredito.some((f) => f.id === ultimoMesmaDesc.forma_pagamento_id)
      ? ultimoMesmaDesc.forma_pagamento_id
      : undefined) ??
    formasSemCredito.find((f) => normalizarDescricao(f.nome).includes("pix"))?.id ??
    formasSemCredito[0]?.id;
  if (!formaPagamentoId) return falha("Cadastre uma forma de pagamento que não seja cartão de crédito.");

  const hoje = hojeSP();
  // Despesa: a pessoa escolhe no modal se é da casa (dividida 50/50, paga por quem lançou) ou só dela (o RLS esconde
  // do parceiro). Receita, e qualquer lançamento de quem está sozinho na família, é sempre de quem lançou: "casal" sem
  // a outra pessoa deixaria à vista dela, quando entrar, o que foi lançado como pessoal. Valor desconhecido = privado.
  const emCasal = tipo === "Despesa" && ctx.members.length > 1 && escopoBruto === "casal";
  // As mesmas regras do formulário completo (teto do valor, tamanho da descrição): nada é cortado em silêncio.
  const erro = validarLancamento({
    data: hoje,
    descricao,
    categoriaId,
    formaPagamentoId,
    tipo,
    respType: emCasal ? "casal" : "member",
    respMemberId: emCasal ? null : ctx.memberId,
    splitPct: emCasal ? 50 : null,
    valor,
    dataPagamento: hoje,
    statusPagamento: "Pago",
    parcelas: 1,
  });
  if (erro) return falha(erro);

  const { data: inserido, error } = await supabase
    .from("lancamentos")
    .insert({
      household_id: ctx.householdId,
      data: hoje,
      data_pagamento: hoje,
      descricao,
      categoria_id: categoriaId,
      forma_pagamento_id: formaPagamentoId,
      tipo,
      resp_type: emCasal ? "casal" : "member",
      resp_member_id: emCasal ? null : ctx.memberId,
      split_pct: emCasal ? 50 : null,
      pago_por: emCasal ? ctx.memberId : null,
      valor,
      status_pagamento: "Pago",
      created_by: ctx.userId,
    })
    .select("id")
    .single<{ id: string }>();

  if (error || !inserido) return falha(msgErro(error, "Não foi possível salvar o lançamento rápido."));

  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
  return { ...OK, id: inserido.id, descricao, valor, categoria: catsDoTipo.find((c) => c.id === categoriaId)?.nome };
}
