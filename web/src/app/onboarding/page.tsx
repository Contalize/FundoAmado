import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getHouseholdContext } from "@/lib/household";
import { OnboardingForm } from "./OnboardingForm";

export const metadata: Metadata = { title: "Começar" };

export default async function OnboardingPage() {
  const ctx = await getHouseholdContext();
  if (ctx) redirect("/dashboard");

  return <OnboardingForm />;
}
