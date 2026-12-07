"use server";

import { falha, OK, type ActionResult, MSG_SEM_SESSAO } from "@/lib/actions";
import { ausenteNoBanco } from "@/lib/consulta";
import { getHouseholdContext } from "@/lib/household";
import { contasDoHistorico, lugaresDoHistorico } from "@/lib/lancamento-rapido";
import { sugestoesDeCategoria, type SugestoesCategoria } from "@/lib/lancamentos";
import type { ProjetoDoPeriodo } from "@/lib/projetos";
import { createClient } from "@/lib/supabase/server";
import type { Categoria, FormaPagamento, Lancamento, Projeto, TipoConta } from "@/lib/supabase/types";
import type { CartaoOpcao, ContaOpcao } from "@/components/lancamentos/LancamentoForm";

export interface DadosParaLancar extends SugestoesCategoria {
  categorias: Categoria[];
  formas: FormaPagamento[];
  // O tipo acha a carteira (dinheiro).
  contas: (ContaOpcao & { tipo: TipoConta })[];
  cartoes: CartaoOpcao[];
  // Conta usada por último com cada forma ("Pix → Nubank") e o último cartão: o modal já vem com eles marcados.
  contaPorForma: Record<string, string>;
  cartaoRecente: string | null;
  // "Onde foi?": os locais já usados em cada categoria, do mais usado ao menos (só das linhas que a RLS deixa ver).
  lugaresPorCategoria: Record<string, string[]>;
  // "Faz parte da viagem?": projetos ativos com período (início e fim, 0036). O modal filtra pela data e pelo escopo.
  projetos: ProjetoDoPeriodo[];
  // Quem lança: o projeto "Só meu" sugerido é o desta pessoa.
  memberId: string;
}

// O que o modal do "+" precisa para lançar como o formulário completo: categorias (com subcategoria), formas de
// pagamento, contas e cartões da família, e os atalhos de categoria pelo histórico. Lido ao abrir o modal (não no
// layout, que ficaria com a lista velha depois de cadastrar uma conta). A gravação vai por criarLancamentoRapido.
export async function dadosParaLancar(): Promise<ActionResult & { dados?: DadosParaLancar }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return falha(MSG_SEM_SESSAO);
  const supabase = await createClient();
  const [resCategorias, resFormas, resContas, resCartoes, resRecentes, resProjetos] = await Promise.all([
    supabase
      .from("categorias")
      .select("id, household_id, nome, nivel1, nivel2")
      .eq("household_id", ctx.householdId)
      .order("nivel1")
      .order("nome")
      .returns<Categoria[]>(),
    supabase
      .from("formas_pagamento")
      .select("id, household_id, nome")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<FormaPagamento[]>(),
    supabase
      .from("contas")
      .select("id, nome, tipo, resp_type, arquivada")
      .eq("household_id", ctx.householdId)
      .eq("arquivada", false)
      .order("nome")
      .returns<(ContaOpcao & { tipo: TipoConta })[]>(),
    supabase
      .from("cartoes")
      .select("id, nome, dia_fechamento, dia_vencimento, resp_type, arquivado")
      .eq("household_id", ctx.householdId)
      .eq("arquivado", false)
      .order("nome")
      .returns<CartaoOpcao[]>(),
    supabase
      .from("lancamentos")
      .select("descricao, categoria_id, tipo, forma_pagamento_id, conta_id, cartao_id, fornecedor")
      .eq("household_id", ctx.householdId)
      .order("created_at", { ascending: false })
      .limit(300)
      .returns<
        Pick<Lancamento, "descricao" | "categoria_id" | "tipo" | "forma_pagamento_id" | "conta_id" | "cartao_id" | "fornecedor">[]
      >(),
    // "*": antes da 0036 não há data_inicio, e pedir a coluna pelo nome derrubaria a leitura.
    supabase
      .from("projetos")
      .select("*")
      .eq("household_id", ctx.householdId)
      .eq("status", "Ativo")
      .returns<Projeto[]>(),
  ]);
  // Falha de leitura não vira lista vazia: o modal mostraria "sem categorias" e a pessoa cadastraria de novo.
  // Contas e cartões ausentes (banco antes da 0008/0028) seguem vazios, como no formulário completo.
  const erroContas = ausenteNoBanco(resContas.error) ? null : resContas.error;
  const erroCartoes = ausenteNoBanco(resCartoes.error) ? null : resCartoes.error;
  if (resCategorias.error || resFormas.error || resRecentes.error || erroContas || erroCartoes) {
    return falha("Não foi possível carregar as categorias e formas de pagamento.");
  }
  const usos = contasDoHistorico(resRecentes.data ?? []);
  return {
    ...OK,
    dados: {
      categorias: resCategorias.data ?? [],
      formas: resFormas.data ?? [],
      contas: resContas.data ?? [],
      cartoes: resCartoes.data ?? [],
      ...sugestoesDeCategoria(resRecentes.data ?? []),
      contaPorForma: usos.porForma,
      cartaoRecente: usos.cartao,
      lugaresPorCategoria: lugaresDoHistorico(resRecentes.data ?? []),
      memberId: ctx.memberId,
      // Só uma sugestão: sem os projetos (falha de leitura), o modal lança do mesmo jeito.
      projetos: (resProjetos.error ? [] : (resProjetos.data ?? []))
        .filter((p) => p.data_inicio && p.data_limite)
        .map((p) => ({
          id: p.id,
          nome: p.nome,
          icone: p.icone,
          status: p.status,
          resp_type: p.resp_type,
          resp_member_id: p.resp_member_id,
          data_inicio: p.data_inicio,
          data_limite: p.data_limite,
        })),
    },
  };
}
