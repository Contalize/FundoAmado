import { cookies } from "next/headers";
import Link from "next/link";
import { AuthCard } from "@/components/auth/AuthCard";
import { COOKIE_RECOVERY } from "@/lib/recovery-cookie";
import { RedefinirSenhaForm } from "./RedefinirSenhaForm";

// Só chega aqui com o formulário quem veio de um link de recuperação válido há pouco
// (cookie setado em src/app/auth/confirm/route.ts) — senão, qualquer sessão logada
// trocaria a própria senha sem digitar a atual.
export default async function RedefinirSenhaPage() {
  const cookieStore = await cookies();
  const autorizado = cookieStore.get(COOKIE_RECOVERY)?.value === "1";

  if (!autorizado) {
    return (
      <AuthCard>
        <div className="login-title">Link expirado</div>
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
