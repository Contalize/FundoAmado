import type { HouseholdInvite } from "@/lib/supabase/types";

export type EstadoConvite = "pendente" | "usado" | "expirado";

// Usado em /convites (lista completa) e no dashboard (só pra decidir se mostra o InviteCard).
export function estadoDoConvite(inv: Pick<HouseholdInvite, "expires_at" | "used_at">): EstadoConvite {
  if (inv.used_at) return "usado";
  return new Date(inv.expires_at) < new Date() ? "expirado" : "pendente";
}
