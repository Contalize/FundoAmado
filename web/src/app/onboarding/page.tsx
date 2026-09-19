import { redirect } from "next/navigation";
import { getHouseholdContext } from "@/lib/household";
import { OnboardingForm } from "./OnboardingForm";

export default async function OnboardingPage() {
  const ctx = await getHouseholdContext();
  if (ctx) redirect("/dashboard");

  return <OnboardingForm />;
}
