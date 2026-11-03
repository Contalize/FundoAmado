import type { ReactNode } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { TERMOS_DATA } from "@/lib/termos";

// Casca dos Termos de Uso e da Política de Privacidade: páginas públicas, de leitura, sem o menu do app.
export function PaginaLegal({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="legal">
      <Link href="/" className="legal-logo" aria-label="FundoAmado: ir para o início">
        <Logo className="logo-img--sm" />
      </Link>
      <h1>{titulo}</h1>
      <p className="legal-versao">Versão de {TERMOS_DATA}</p>
      {children}
      <nav className="legal-rodape" aria-label="Documentos">
        <Link href="/termos">Termos de Uso</Link>
        <Link href="/privacidade">Política de Privacidade</Link>
      </nav>
    </main>
  );
}
