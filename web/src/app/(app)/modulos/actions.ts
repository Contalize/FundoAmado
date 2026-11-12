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
  // Renovação recusada = sessão já encerrada no Supabase (ex.: refresh token reapresentado). O @supabase/ssr não apaga
  // os cookies nesse caso e o token antigo vale até 1 h: o proxy traria a pessoa de volta para cá sem saída (o login
  // também redireciona quem tem sessão). Sai e entra de novo; o token novo já vem com a escolha salva.
  if (erroRenovar) {
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login");
  }

  revalidatePath("/", "layout");
  // Só dois destinos possíveis (nada vindo do formulário vira URL).
  redirect(formData.get("voltar") === "mais" ? "/mais" : "/dashboard");
}
