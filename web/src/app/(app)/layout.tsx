import { redirect } from "next/navigation";
import { getHouseholdContext } from "@/lib/household";
import { TabBar } from "@/components/TabBar";
import { LogoutButton } from "@/components/LogoutButton";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getHouseholdContext();
  if (!ctx) redirect("/onboarding");

  const eu = ctx.members.find((m) => m.user_id === ctx.userId);

  return (
    <div id="app">
      <div className="header">
        <div className="header-left">
          <h1>{ctx.householdName}</h1>
          <div className="period">Olá, {eu?.profiles?.display_name ?? "você"}</div>
        </div>
        <div className="header-right">
          <LogoutButton />
        </div>
      </div>

      <div className="content">{children}</div>

      <TabBar />
    </div>
  );
}
