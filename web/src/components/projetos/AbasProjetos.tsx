import Link from "next/link";

const ABAS = [
  { id: "projetos", label: "Projetos", href: "/projetos" },
  { id: "tarefas", label: "Tarefas", href: "/tarefas" },
] as const;

// Projetos e Tarefas dividem a aba "Projetos" do menu: as tarefas pertencem aos projetos.
export function AbasProjetos({ atual }: { atual: (typeof ABAS)[number]["id"] }) {
  return (
    <div className="plan-pill-bar" role="tablist">
      {ABAS.map((a) => (
        <Link
          key={a.id}
          role="tab"
          aria-selected={a.id === atual}
          href={a.href}
          className={`plan-pill${a.id === atual ? " active" : ""}`}
        >
          {a.label}
        </Link>
      ))}
    </div>
  );
}
