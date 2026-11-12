import type { Metadata } from "next";
import { TituloDaPagina } from "@/components/TituloDaPagina";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { exigirHousehold } from "@/lib/household";
import { createClient } from "@/lib/supabase/server";
import { LogoutButton } from "@/components/LogoutButton";
import { FormNome, FormSenha } from "./ContaForms";

export const metadata: Metadata = { title: "Conta" };

export default async function ContaPage() {
  const ctx = await exigirHousehold();
  const eu = ctx.members.find((m) => m.user_id === ctx.userId);

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const email = typeof data?.claims.email === "string" ? data.claims.email : "";

  return (
    <>
      <TituloDaPagina>Conta</TituloDaPagina>
      <div className="card">
        <div className="form-label" style={{ marginBottom: 4 }}>
          E-mail
        </div>
        <div style={{ fontSize: 14 }}>{email}</div>
      </div>

      <FormNome displayName={eu?.profiles?.display_name ?? ""} />
      <FormSenha />

      <div className="card">
        <Link href="/convites" className="link-linha">
          Família e convites <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/conta/regime" className="link-linha">
          Regime de bens e divisão familiar <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/conta/contas" className="link-linha">
          Contas e saldos <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/conta/categorias" className="link-linha">
          Categorias <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/conta/formas" className="link-linha">
          Formas de pagamento <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/conta/historico" className="link-linha">
          Histórico de alterações <ChevronRight size={18} aria-hidden />
        </Link>
      </div>

      <div className="card">
        <LogoutButton />
      </div>
    </>
  );
}
