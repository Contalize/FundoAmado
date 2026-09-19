import { createClient } from "@/lib/supabase/server";
import type { HouseholdMember } from "@/lib/supabase/types";

export interface HouseholdContext {
  userId: string;
  householdId: string;
  householdName: string;
  members: HouseholdMember[];
}

// Household do usuário logado (se tiver). Um usuário pode em teoria
// pertencer a mais de uma no futuro; por ora usamos a mais antiga.
export async function getHouseholdContext(): Promise<HouseholdContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: membership } = await supabase
    .from("household_members")
    .select("household_id, households(name)")
    .eq("user_id", user.id)
    .order("joined_at", { ascending: true })
    .limit(1)
    .maybeSingle<{ household_id: string; households: { name: string } | null }>();

  if (!membership) return null;

  const { data: members } = await supabase
    .from("household_members")
    .select("id, household_id, user_id, role, joined_at, profiles(id, display_name)")
    .eq("household_id", membership.household_id)
    .order("joined_at", { ascending: true })
    .returns<HouseholdMember[]>();

  return {
    userId: user.id,
    householdId: membership.household_id,
    householdName: membership.households?.name ?? "Minha família",
    members: members ?? [],
  };
}
