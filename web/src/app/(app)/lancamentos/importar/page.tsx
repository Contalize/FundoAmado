import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { anoDaUrl, mesDaUrl, periodoAtual } from "@/lib/periodo";
import { sugestoesDeCategoria } from "@/lib/lancamentos";
import { AbasExtrato } from "@/components/AbasExtrato";
import { MonthSelector } from "@/components/MonthSelector";
import { PageHead } from "@/components/PageHead";
import { ImportarExtrato } from "@/components/lancamentos/ImportarExtrato";
import type { Categoria, FormaPagamento, Lancamento } from "@/lib/supabase/types";

export const metadata: Metadata = { title: "Importar extrato" };

export default async function ImportarPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; ano?: string }>;
}) {
  const ctx = await exigirHousehold();
  const sp = await searchParams;
  const atual = periodoAtual();
  const mes = mesDaUrl(sp.mes, atual.mes);
  const ano = anoDaUrl(sp.ano, atual.ano);

  const supabase = await createClient();
  const [{ data: categorias }, { data: formas }, { data: recentes }, sonda] = await Promise.all([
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
    // O que a família já lançou: de lá vem a categoria sugerida para cada descrição do extrato.
    supabase
      .from("lancamentos")
      .select("descricao, categoria_id, tipo")
      .eq("household_id", ctx.householdId)
      .order("created_at", { ascending: false })
      .limit(500)
      .returns<Pick<Lancamento, "descricao" | "categoria_id" | "tipo">[]>(),
    // Antes da 0015 a coluna da chave não existe: a tela avisa logo, em vez de deixar escolher um arquivo à toa.
    supabase.from("lancamentos").select("import_chave").limit(1),
  ]);

  return (
    <>
      <PageHead titulo="Importar extrato">
        <MonthSelector mes={mes} ano={ano} />
      </PageHead>
      <AbasExtrato atual="importar" mes={mes} ano={ano} comDivisao={ctx.members.length > 1} />
      <ImportarExtrato
        categorias={categorias ?? []}
        formasPagamento={formas ?? []}
        sugestoes={sugestoesDeCategoria(recentes ?? [])}
        disponivel={!sonda.error}
      />
    </>
  );
}
