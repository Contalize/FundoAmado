import type { SupabaseClient } from "@supabase/supabase-js";
import { msgErro } from "@/lib/erros";

// Usado no onboarding (primeiro nome) e em /conta (editar depois). Recebe o client e o userId
// já obtidos pelo chamador, para não repetir a chamada de auth.
export async function salvarNomeExibicao(
  supabase: SupabaseClient,
  userId: string,
  displayName: string,
): Promise<string | null> {
  if (displayName.length > 60) return "O nome pode ter até 60 caracteres.";
  const { error } = await supabase.from("profiles").upsert({ id: userId, display_name: displayName });
  return error ? msgErro(error, "Não foi possível salvar seu nome.") : null;
}
