import Link from "next/link";

const ABAS = [
  { id: "lancamentos", label: "Lançamentos", href: "/lancamentos" },
  { id: "divisao", label: "Divisão", href: "/lancamentos/divisao" },
  { id: "analises", label: "Análises", href: "/lancamentos/analises" },
  { id: "importar", label: "Importar", href: "/lancamentos/importar" },
] as const;

// As visões do Extrato (a lista, a divisão da casa, análises e importação de extrato).
// Planejar (/orcamento) é seção própria no menu principal, para não trocar de página fingindo ser aba.
export function AbasExtrato({ atual, mes, ano }: { atual: (typeof ABAS)[number]["id"]; mes: number; ano: number }) {
  return (
    <nav className="plan-pill-bar" aria-label="Visões do Extrato">
      {ABAS.map((a) => (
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
