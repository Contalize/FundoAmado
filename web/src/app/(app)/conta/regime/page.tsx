import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { TituloDaPagina } from "@/components/TituloDaPagina";
import { exigirHousehold } from "@/lib/household";
import { PainelRegimeBens } from "./PainelRegimeBens";

export const metadata: Metadata = {
  title: "Regime de Bens & Modelo Familiar",
};

export default async function RegimeBensPage() {
  const ctx = await exigirHousehold();

  const membros = ctx.members.map((m) => ({
    id: m.id,
    nome: m.profiles?.display_name?.trim() || "Membro",
  }));

  return (
    <>
      <div style={{ marginBottom: 12 }}>
        <Link
          href="/conta"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            fontSize: 13,
            color: "var(--teal-dk)",
            textDecoration: "none",
            fontWeight: 600,
          }}
        >
          <ChevronLeft size={16} aria-hidden />
          Voltar para Conta
        </Link>
      </div>

      <TituloDaPagina>Regime de Bens &amp; Divisão Familiar</TituloDaPagina>

      <PainelRegimeBens membros={membros} />
    </>
  );
}
