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
      {/* Do mais usado para o menos (pedido de 13/11/2026): os cadastros do dia a dia antes; nome e senha, que se mexe
          uma vez, embaixo. */}
      <div className="card">
        <Link href="/conta/categorias" className="link-linha">
          Categorias <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/conta/contas" className="link-linha">
          Contas e saldos <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/cartoes" className="link-linha">
          Cartões e faturas <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/conta/formas" className="link-linha">
          Formas de pagamento <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/convites" className="link-linha">
          Família e convites <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/conta/regime" className="link-linha">
          Regime de bens e divisão familiar <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/conta/historico" className="link-linha">
          Histórico de alterações <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/pets" className="link-linha">
          Pets da casa <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/privacidade" className="link-linha">
          Privacidade e seus dados <ChevronRight size={18} aria-hidden />
        </Link>
        <Link href="/termos" className="link-linha">
          Termos de uso <ChevronRight size={18} aria-hidden />
        </Link>
      </div>

      <div className="card">
        <div className="form-label" style={{ marginBottom: 4 }}>
          E-mail
        </div>
        <div style={{ fontSize: 14 }}>{email}</div>
      </div>

      <FormNome displayName={eu?.profiles?.display_name ?? ""} />
      <FormSenha />

      <div className="card">
        <LogoutButton />
      </div>
    </>
  );
}
