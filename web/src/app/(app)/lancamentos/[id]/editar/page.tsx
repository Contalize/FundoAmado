import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { ehUuid } from "@/lib/form";
import { unwrap } from "@/lib/consulta";
import { caminhoDeVolta } from "@/lib/navegacao";
import { sugestoesDeCategoria, sugestoesDeTexto, ultimosValoresPorDescricao } from "@/lib/lancamentos";
import { LancamentoForm, type CartaoOpcao, type ContaOpcao, type ProjetoOpcao } from "@/components/lancamentos/LancamentoForm";
import { editarLancamento } from "../../actions";
import type { Categoria, FormaPagamento, Lancamento } from "@/lib/supabase/types";

export const metadata: Metadata = { title: "Editar lançamento" };

export default async function EditarLancamentoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ voltar?: string }>;
}) {
  const { id } = await params;
  // Aberto a partir da Divisão, do Início ou de um projeto: "Salvar" volta para lá. A action confere de novo.
  const voltar = caminhoDeVolta((await searchParams).voltar) ?? undefined;
  if (!ehUuid(id)) notFound();
  const ctx = await exigirHousehold();

  const supabase = await createClient();
  const [
    { data: lancamento },
    resCategorias,
    resFormas,
    { data: projetos },
    { data: contas },
    { data: recentes },
    { data: cartoes },
  ] = await Promise.all([
    supabase
      .from("lancamentos")
      .select("*")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .maybeSingle<Lancamento>(),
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
    // Sem a 0004 aplicada a query falha e vira lista vazia (o select de projeto não aparece).
    supabase
      .from("projetos")
      .select("*") // "*": data_inicio só existe depois da 0036 (pedida pelo nome, derrubaria a leitura)
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<ProjetoOpcao[]>(),
    // Idem sem a 0008. Traz as arquivadas também: a conta deste lançamento pode ser uma delas.
    supabase
      .from("contas")
      .select("id, nome, resp_type, arquivada")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<ContaOpcao[]>(),
    // Base das sugestões de fornecedor (datalist), categoria (atalhos) e último valor pago.
    supabase
      .from("lancamentos")
      .select("fornecedor, descricao, categoria_id, tipo, valor")
      .eq("household_id", ctx.householdId)
      .order("created_at", { ascending: false })
      .limit(500)
      .returns<Pick<Lancamento, "fornecedor" | "descricao" | "categoria_id" | "tipo" | "valor">[]>(),
    // Sem a 0028 a query falha e vira lista vazia (Crédito sem cartão, como antes). Traz os arquivados: o cartão deste
    // lançamento pode ser um deles.
    supabase
      .from("cartoes")
      .select("id, nome, dia_fechamento, dia_vencimento, resp_type, arquivado")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<CartaoOpcao[]>(),
  ]);

  if (!lancamento) notFound();
  // Sem categorias ou formas o formulário não salva: erro de leitura vai para a tela de erro, não abre vazio.
  const categorias = unwrap(resCategorias);
  const formasPagamento = unwrap(resFormas);

  return (
    <LancamentoForm
      categorias={categorias}
      formasPagamento={formasPagamento}
      projetos={projetos ?? []}
      contas={contas ?? []}
      cartoes={cartoes ?? []}
      members={ctx.members}
      meuMembroId={ctx.memberId}
      familia={ctx.householdName}
      sugestoesFornecedor={sugestoesDeTexto((recentes ?? []).map((l) => l.fornecedor))}
      sugestoesCategoria={sugestoesDeCategoria(recentes ?? [])}
      ultimosValores={ultimosValoresPorDescricao(recentes ?? [])}
      action={editarLancamento.bind(null, id, voltar)}
      lancamento={lancamento}
      submitLabel="Salvar alterações"
      titulo="Editar lançamento"
    />
  );
}
