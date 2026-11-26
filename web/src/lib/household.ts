import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { HouseholdMember } from "@/lib/supabase/types";
import { TODOS_OS_MODULOS, modulosEscolhidos, type ModuloId } from "@/lib/modulos";

export interface HouseholdContext {
  userId: string;
  householdId: string;
  // id do próprio usuário em household_members (o "dono" do que é individual).
  memberId: string;
  householdName: string;
  // Limite de pessoas da família (households.max_members).
  maxMembers: number;
  members: HouseholdMember[];
  // Módulos que ESTA pessoa escolheu ver (metadados da conta); sem escolha ainda, todos.
  modulos: ModuloId[];
}

// Household do usuário logado (se tiver). Um usuário pode em teoria
// pertencer a mais de uma no futuro; por ora usamos a mais antiga.
// cache(): layout e página chamam isto na mesma requisição; roda uma vez só.
export const getHouseholdContext = cache(async (): Promise<HouseholdContext | null> => {
  const supabase = await createClient();
  // getClaims() verifica o JWT localmente (sem chamada de rede) quando o projeto usa chaves
  // assimétricas; sem elas, cai sozinho pra o mesmo round-trip que getUser() já fazia.
  const { data } = await supabase.auth.getClaims();
  if (!data) return null;
  const userId = data.claims.sub;

  // Erro do banco NÃO é "sem família": devolver null aqui mandaria quem está logado para o onboarding durante uma
  // falha passageira. Lançar cai no error.tsx, com "tentar de novo".
  // Uma ida só ao banco: o vínculo, a família e os membros dela (com a parte combinada na Divisão, 0020) no embed.
  const { data: membership, error: erroVinculo } = await supabase
    .from("household_members")
    .select(
      "id, household_id, households(name, max_members, household_members(id, household_id, user_id, role, joined_at, parte_pct, profiles(id, display_name)))",
    )
    .eq("user_id", userId)
    .order("joined_at", { ascending: true })
    .limit(1)
    .maybeSingle<{
      id: string;
      household_id: string;
      households: { name: string; max_members: number; household_members: HouseholdMember[] | null } | null;
    }>();

  if (erroVinculo) throw new Error("Não foi possível ler a família.");
  if (!membership) return null;
  if (!membership.households?.household_members?.length) throw new Error("Não foi possível ler a família.");
  const members = [...(membership.households?.household_members ?? [])].sort((a, b) =>
    a.joined_at.localeCompare(b.joined_at),
  );

  return {
    userId,
    memberId: membership.id,
    householdId: membership.household_id,
    householdName: membership.households?.name ?? "Minha família",
    maxMembers: membership.households?.max_members ?? 2,
    members,
    modulos: modulosEscolhidos(data.claims.user_metadata) ?? TODOS_OS_MODULOS,
  };
});

// Para páginas que só fazem sentido com família: sem ela o usuário ainda está no onboarding.
// (Actions não usam: lá a falta de família vira { error }, não redirect.)
export async function exigirHousehold(): Promise<HouseholdContext> {
  const ctx = await getHouseholdContext();
  if (!ctx) redirect("/onboarding");
  return ctx;
}
