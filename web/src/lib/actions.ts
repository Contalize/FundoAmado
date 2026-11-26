import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext, type HouseholdContext } from "@/lib/household";

// Formato comum de retorno das actions com formulário.
export interface ActionResult {
  error: string | null;
}

export const OK: ActionResult = { error: null };
export const falha = (error: string): ActionResult => ({ error });
export const MSG_SEM_SESSAO = "Sua sessão expirou. Entre de novo.";
export const SEM_SESSAO: ActionResult = falha(MSG_SEM_SESSAO);

// Pega household + client uma vez só; devolve SEM_SESSAO se não tiver sessão/família.
// `fn` roda com os dois já garantidos.
export async function comContexto<T extends ActionResult>(
  fn: (
    ctx: HouseholdContext,
    supabase: Awaited<ReturnType<typeof createClient>>,
  ) => Promise<T>,
): Promise<T | ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return SEM_SESSAO;
  const supabase = await createClient();
  return fn(ctx, supabase);
}

// O gasto de um projeto é a soma dos lançamentos ligados a ele: lancamentos/actions.ts e
// projetos/actions.ts precisam revalidar as mesmas rotas depois de mexer em qualquer um dos dois.
export function revalidarProjetos() {
  revalidatePath("/projetos");
  revalidatePath("/projetos/[id]", "page");
}
