"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { UserRound, X } from "lucide-react";
import { ehTelaDeFluxo } from "@/lib/navegacao";

// Telas comuns: atalho para Configurações. Telas de fluxo (novo/editar lançamento): Fechar, que
// volta para onde a pessoa estava (ou para o Extrato, se a tela foi aberta direto por link).
export function BotaoDoCabecalho() {
  const pathname = usePathname();
  const router = useRouter();

  if (!ehTelaDeFluxo(pathname)) {
    return (
      <Link href="/conta" className="avatar-btn" aria-label="Minha conta">
        <UserRound size={22} aria-hidden />
      </Link>
    );
  }

  return (
    <button
      type="button"
      className="avatar-btn"
      aria-label="Fechar"
      onClick={() => (window.history.length > 1 ? router.back() : router.push("/lancamentos"))}
    >
      <X size={22} aria-hidden />
    </button>
  );
}
