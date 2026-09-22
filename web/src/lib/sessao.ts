"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Logout no servidor: limpa a sessão nos cookies antes de redirecionar, em vez de só
// desconectar o client no navegador (o cookie sobrevivia até o próximo refresh).
export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
