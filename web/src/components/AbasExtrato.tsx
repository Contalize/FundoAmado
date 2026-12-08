"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

const ABAS = [
  { id: "lancamentos", label: "Lançamentos", href: "/lancamentos" },
  { id: "pagar-receber", label: "A pagar e receber", href: "/lancamentos/pagar-receber" },
  { id: "fluxo", label: "Fluxo de caixa", href: "/lancamentos/fluxo-de-caixa" },
  { id: "cartoes", label: "Cartões", href: "/cartoes" },
  { id: "divisao", label: "Divisão", href: "/lancamentos/divisao" },
  { id: "analises", label: "Análises", href: "/lancamentos/analises" },
  { id: "importar", label: "Importar", href: "/lancamentos/importar" },
] as const;

// As visões do Extrato (a lista, a divisão da casa, análises e importação de extrato).
// Planejar (/orcamento) é seção própria no menu principal, para não trocar de página fingindo ser aba.
// `comDivisao`: a Divisão só faz sentido com 2 ou mais pessoas; sozinho a aba some.
export function AbasExtrato({
  atual,
  mes,
  ano,
  comDivisao = true,
}: {
  atual: (typeof ABAS)[number]["id"];
  mes: number;
  ano: number;
  comDivisao?: boolean;
}) {
  // Seis pílulas não cabem em 390 px: a faixa rola até a aba atual ficar no meio (só a faixa, não a página).
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const faixa = ref.current;
    const ativa = faixa?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!faixa || !ativa) return;
    const f = faixa.getBoundingClientRect();
    const a = ativa.getBoundingClientRect();
    faixa.scrollLeft += a.left - f.left - (f.width - a.width) / 2;
  }, [atual]);

  return (
    <nav ref={ref} className="plan-pill-bar" aria-label="Visões do Extrato">
      {ABAS.filter((a) => comDivisao || a.id !== "divisao").map((a) => (
        <Link
          key={a.id}
          aria-current={a.id === atual ? "page" : undefined}
          href={`${a.href}?mes=${mes}&ano=${ano}`}
          className={`plan-pill${a.id === atual ? " active" : ""}`}
        >
          {a.label}
        </Link>
      ))}
    </nav>
  );
}
