"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { modulosDoFormulario } from "@/lib/modulos";
import type { ActionResult } from "@/lib/actions";

// Preferência de tela de cada pessoa (não é dado da família nem regra de acesso): vai nos metadados da conta.
export async function salvarModulos(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const modulos = modulosDoFormulario(formData);
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ data: { modulos } });
  if (error) return { error: "Não foi possível salvar a escolha. Tente de novo." };
  // O menu e o proxy leem a escolha do token: sem renovar, o token antigo traria a pessoa de volta para cá.
  const { error: erroRenovar } = await supabase.auth.refreshSession();
  if (erroRenovar) return { error: "Escolha salva, mas a sessão não renovou. Entre de novo." };

  revalidatePath("/", "layout");
  // Só dois destinos possíveis (nada vindo do formulário vira URL).
  redirect(formData.get("voltar") === "mais" ? "/mais" : "/dashboard");
}
