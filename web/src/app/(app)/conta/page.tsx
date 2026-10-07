import Link from "next/link";
import { exigirHousehold } from "@/lib/household";
import { createClient } from "@/lib/supabase/server";
import { LogoutButton } from "@/components/LogoutButton";
import { FormNome, FormSenha } from "./ContaForms";

export default async function ContaPage() {
  const ctx = await exigirHousehold();
  const eu = ctx.members.find((m) => m.user_id === ctx.userId);

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims.email === "string" ? data.claims.email : "";

  return (
    <>
      <div className="card">
        <div className="form-label" style={{ marginBottom: 4 }}>
          E-mail
        </div>
        <div style={{ fontSize: 14 }}>{email}</div>
      </div>

      <FormNome displayName={eu?.profiles?.display_name ?? ""} />
      <FormSenha />

      <div className="card">
        <Link href="/convites" style={{ fontWeight: 700, fontSize: 14 }}>
          Família e convites →
        </Link>
      </div>

      <div className="card">
        <LogoutButton />
      </div>
    </>
  );
}
