import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { sugestoesDeTexto } from "@/lib/lancamentos";
import { LancamentoForm, type ProjetoOpcao } from "@/components/lancamentos/LancamentoForm";
import { criarLancamento } from "../actions";
import type { Categoria, FormaPagamento, Lancamento } from "@/lib/supabase/types";

export default async function NovoLancamentoPage() {
  const ctx = await exigirHousehold();

  const supabase = await createClient();
  const [{ data: categorias }, { data: formasPagamento }, { data: projetos }, { data: recentes }] =
    await Promise.all([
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
      // Base das sugestões de conta e fornecedor (datalist).
      supabase
        .from("lancamentos")
        .select("conta, fornecedor")
        .eq("household_id", ctx.householdId)
        .order("created_at", { ascending: false })
        .limit(500)
        .returns<Pick<Lancamento, "conta" | "fornecedor">[]>(),
    ]);

  return (
    <LancamentoForm
      categorias={categorias ?? []}
      formasPagamento={formasPagamento ?? []}
      projetos={projetos ?? []}
      members={ctx.members}
      meuMembroId={ctx.memberId}
      sugestoesConta={sugestoesDeTexto((recentes ?? []).map((l) => l.conta))}
      sugestoesFornecedor={sugestoesDeTexto((recentes ?? []).map((l) => l.fornecedor))}
      action={criarLancamento}
      submitLabel="Salvar Lançamento"
      titulo="💸 Novo Lançamento"
    />
  );
}
