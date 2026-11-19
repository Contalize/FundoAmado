import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { aceitouTermosVigentes } from "@/lib/termos";
import { AceitarTermosForm } from "./AceitarTermosForm";

export const metadata: Metadata = { title: "Aceitar os termos" };

export default async function AceitarTermosPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) redirect("/login");
  const metadados = data.claims.user_metadata;
  if (aceitouTermosVigentes(metadados)) redirect("/dashboard");

  return <AceitarTermosForm atualizacao={typeof metadados?.termos_versao === "string"} />;
}
