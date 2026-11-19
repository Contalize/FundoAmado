import type { Metadata } from "next";
import { exigirHousehold } from "@/lib/household";
import { createClient } from "@/lib/supabase/server";
import { modulosEscolhidos } from "@/lib/modulos";
import { FIXOS_SUGERIDOS, perguntarDivisao } from "@/lib/primeiro-acesso";
import { PageHead } from "@/components/PageHead";
import { EscolherModulos } from "./EscolherModulos";
import { PrimeiroAcesso } from "./PrimeiroAcesso";

export const metadata: Metadata = { title: "Escolher módulos" };

export default async function ModulosPage({ searchParams }: { searchParams: Promise<{ voltar?: string }> }) {
  // Sem família ainda, o onboarding vem antes (ele volta para cá pelo proxy depois de criar a família).
  const ctx = await exigirHousehold();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const escolhidos = modulosEscolhidos(data?.claims.user_metadata);
  const { voltar } = await searchParams;

  if (escolhidos !== null) {
    return (
      <>
        <PageHead titulo="Escolher módulos" />
        <EscolherModulos marcados={escolhidos} voltar={voltar === "mais" ? "mais" : "inicio"} />
      </>
    );
  }

  // Primeiro acesso. Quem entra por convite pode achar a família já arrumada: o que já existe não se pergunta de novo.
  const [{ data: partes }, { data: fixos }, { data: projetos }] = await Promise.all([
    supabase
      .from("household_members")
      .select("id, parte_pct")
      .eq("household_id", ctx.householdId)
      .returns<{ id: string; parte_pct: number | null }[]>(),
    supabase.from("recorrentes").select("descricao").eq("household_id", ctx.householdId).returns<{ descricao: string }[]>(),
    supabase
      .from("projetos")
      .select("modelo")
      .eq("household_id", ctx.householdId)
      .eq("status", "Ativo")
      .returns<{ modelo: string | null }[]>(),
  ]);
  const parteDe = new Map((partes ?? []).map((p) => [p.id, p.parte_pct]));
  const descricoes = new Set((fixos ?? []).map((f) => f.descricao.toLowerCase()));

  return (
    <>
      <PageHead titulo="Vamos começar" />
      <PrimeiroAcesso
        membros={ctx.members.map((m) => ({ id: m.id, nome: m.profiles?.display_name?.trim() || "Membro" }))}
        comDivisao={perguntarDivisao(ctx.members.map((m) => parteDe.get(m.id) ?? null))}
        fixosJaCadastrados={FIXOS_SUGERIDOS.filter((f) => descricoes.has(f.descricao.toLowerCase())).map((f) => f.id)}
        modelosAtivos={(projetos ?? []).flatMap((p) => (p.modelo ? [p.modelo] : []))}
      />
    </>
  );
}
