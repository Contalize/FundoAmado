import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { AuthCard } from "@/components/auth/AuthCard";
import { createClient } from "@/lib/supabase/server";
import { COOKIE_RECOVERY, cookieRecuperacaoValido } from "@/lib/recovery-cookie";
import { RedefinirSenhaForm } from "./RedefinirSenhaForm";

export const metadata: Metadata = { title: "Nova senha" };

// Só chega aqui com o formulário quem veio de um link de recuperação válido há pouco
// (cookie setado em src/app/auth/confirm/route.ts) — senão, qualquer sessão logada
// trocaria a própria senha sem digitar a atual.
export default async function RedefinirSenhaPage() {
  const cookieStore = await cookies();
  const { data } = await (await createClient()).auth.getClaims();
  const autorizado = cookieRecuperacaoValido(cookieStore.get(COOKIE_RECOVERY)?.value, data?.claims.sub);

  if (!autorizado) {
    return (
      <AuthCard>
        <h1 className="login-title">Link expirado</h1>
        <p className="login-subtitle">
          Esse link de redefinição de senha não é mais válido. Peça um novo.
        </p>
        <Link href="/esqueci-senha" className="login-switch-link">
          Pedir novo link
        </Link>
      </AuthCard>
    );
  }

  return <RedefinirSenhaForm />;
}
