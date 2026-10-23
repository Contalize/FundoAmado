import Link from "next/link";

const ABAS = [
  { id: "lancamentos", label: "Lançamentos", href: "/lancamentos" },
  { id: "analises", label: "Análises", href: "/lancamentos/analises" },
] as const;

// As duas visões do Extrato. O mês escolhido acompanha a troca de aba.
export function AbasExtrato({ atual, mes, ano }: { atual: (typeof ABAS)[number]["id"]; mes: number; ano: number }) {
  return (
    <div className="plan-pill-bar" role="tablist">
      {ABAS.map((a) => (
        <Link
          key={a.id}
          role="tab"
          aria-selected={a.id === atual}
          href={`${a.href}?mes=${mes}&ano=${ano}`}
          className={`plan-pill${a.id === atual ? " active" : ""}`}
        >
          {a.label}
        </Link>
      ))}
    </div>
  );
}
