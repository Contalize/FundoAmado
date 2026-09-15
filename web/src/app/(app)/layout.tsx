import { createClient } from "@/lib/supabase/server";
import { TabBar } from "@/components/TabBar";
import { LogoutButton } from "@/components/LogoutButton";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <div id="app">
      <div className="header">
        <div className="header-left">
          <h1>💰 Finanças do Casal</h1>
          <div className="period">{user?.email}</div>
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
