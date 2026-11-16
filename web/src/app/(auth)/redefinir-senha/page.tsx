import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { TimerOff } from "lucide-react";
import { AuthCard } from "@/components/auth/AuthCard";
import { createClient } from "@/lib/supabase/server";
import { COOKIE_RECOVERY, RECOVERY_PATH, cookieRecuperacaoValido } from "@/lib/recovery-cookie";
import { RedefinirSenhaForm } from "./RedefinirSenhaForm";

export const metadata: Metadata = { title: "Nova senha" };

// Só chega ao formulário quem veio de um link de recuperação:
// - com `token_hash` na URL (link do template do README): o token vai junto no formulário e só é conferido, e
//   gasto, quando a senha nova é enviada (action `redefinirSenha`);
// - ou com o cookie gravado em src/app/auth/confirm/route.ts depois de um link com `code`.
// Sem um dos dois, qualquer sessão logada trocaria a própria senha sem digitar a atual.
export default async function RedefinirSenhaPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string; code?: string }>;
}) {
  const { token_hash, code } = await searchParams;
  // E-mail enviado antes de 14/11/2026 (o link voltava direto para cá): quem troca o código é o /auth/confirm.
  if (code) redirect(`/auth/confirm?code=${encodeURIComponent(code)}&next=${RECOVERY_PATH}`);
  if (token_hash) return <RedefinirSenhaForm tokenHash={token_hash} />;

  const cookieStore = await cookies();
  const { data } = await (await createClient()).auth.getClaims();
  const autorizado = cookieRecuperacaoValido(cookieStore.get(COOKIE_RECOVERY)?.value, data?.claims.sub);

  if (!autorizado) {
    return (
      <AuthCard
        icone={<TimerOff size={24} />}
        titulo="Esse link não vale mais"
        subtitulo="O link de senha vale por pouco tempo e só uma vez, e um pedido novo cancela o anterior. Peça outro e use o e-mail mais recente."
      >
        <Link href="/esqueci-senha" className="btn-submit">
          Pedir novo link
        </Link>
      </AuthCard>
    );
  }

  return <RedefinirSenhaForm />;
}
