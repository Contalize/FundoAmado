import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext } from "@/lib/household";
import { LancamentoForm } from "@/components/lancamentos/LancamentoForm";
import { editarLancamento } from "../../actions";
import type { Categoria, FormaPagamento, Lancamento } from "@/lib/supabase/types";

export default async function EditarLancamentoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await getHouseholdContext();
  if (!ctx) redirect("/onboarding");

  const supabase = await createClient();
  const [{ data: lancamento }, { data: categorias }, { data: formasPagamento }] =
    await Promise.all([
      supabase.from("lancamentos").select("*").eq("id", id).maybeSingle<Lancamento>(),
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
    ]);

  if (!lancamento) notFound();

  return (
    <LancamentoForm
      categorias={categorias ?? []}
      formasPagamento={formasPagamento ?? []}
      members={ctx.members}
      action={editarLancamento.bind(null, id)}
      lancamento={lancamento}
      submitLabel="Salvar Alterações"
      titulo="✏️ Editar Lançamento"
    />
  );
}
