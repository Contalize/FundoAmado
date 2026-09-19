import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext } from "@/lib/household";
import { LancamentoForm } from "@/components/lancamentos/LancamentoForm";
import { criarLancamento } from "../actions";
import type { Categoria, FormaPagamento } from "@/lib/supabase/types";

export default async function NovoLancamentoPage() {
  const ctx = await getHouseholdContext();
  if (!ctx) redirect("/onboarding");

  const supabase = await createClient();
  const [{ data: categorias }, { data: formasPagamento }] = await Promise.all([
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

  return (
    <LancamentoForm
      categorias={categorias ?? []}
      formasPagamento={formasPagamento ?? []}
      members={ctx.members}
      action={criarLancamento}
      submitLabel="Salvar Lançamento"
      titulo="💸 Novo Lançamento"
    />
  );
}
