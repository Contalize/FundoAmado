import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getHouseholdContext } from "@/lib/household";
import { createClient } from "@/lib/supabase/server";
import { OnboardingForm } from "./OnboardingForm";

export const metadata: Metadata = { title: "Começar" };

export default async function OnboardingPage() {
  const ctx = await getHouseholdContext();
  if (ctx) redirect("/dashboard");

  // O nome digitado no cadastro volta como sugestão (a pessoa pode trocar aqui).
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const nome = data?.claims.user_metadata?.display_name;

  return <OnboardingForm nomeSugerido={typeof nome === "string" ? nome : ""} />;
}
