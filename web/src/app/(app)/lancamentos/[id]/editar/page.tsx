import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { ehUuid } from "@/lib/form";
import { sugestoesDeCategoria, sugestoesDeTexto } from "@/lib/lancamentos";
import { LancamentoForm, type ContaOpcao, type ProjetoOpcao } from "@/components/lancamentos/LancamentoForm";
import { editarLancamento } from "../../actions";
import type { Categoria, FormaPagamento, Lancamento } from "@/lib/supabase/types";

export const metadata: Metadata = { title: "Editar lançamento" };

export default async function EditarLancamentoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!ehUuid(id)) notFound();
  const ctx = await exigirHousehold();

  const supabase = await createClient();
  const [
    { data: lancamento },
    { data: categorias },
    { data: formasPagamento },
    { data: projetos },
    { data: contas },
    { data: recentes },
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
      .select("id, nome, icone, resp_type, status")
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
    // Base das sugestões de conta, fornecedor (datalist) e categoria (atalhos).
    supabase
      .from("lancamentos")
      .select("conta, fornecedor, descricao, categoria_id, tipo")
      .eq("household_id", ctx.householdId)
      .order("created_at", { ascending: false })
      .limit(500)
      .returns<Pick<Lancamento, "conta" | "fornecedor" | "descricao" | "categoria_id" | "tipo">[]>(),
  ]);

  if (!lancamento) notFound();

  return (
    <LancamentoForm
      categorias={categorias ?? []}
      formasPagamento={formasPagamento ?? []}
      projetos={projetos ?? []}
      contas={contas ?? []}
      members={ctx.members}
      meuMembroId={ctx.memberId}
      familia={ctx.householdName}
      sugestoesConta={sugestoesDeTexto((recentes ?? []).map((l) => l.conta))}
      sugestoesFornecedor={sugestoesDeTexto((recentes ?? []).map((l) => l.fornecedor))}
      sugestoesCategoria={sugestoesDeCategoria(recentes ?? [])}
      action={editarLancamento.bind(null, id)}
      lancamento={lancamento}
      submitLabel="Salvar alterações"
      titulo="Editar lançamento"
    />
  );
}
