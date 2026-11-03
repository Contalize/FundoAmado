"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { LayoutDashboard, Receipt, FolderKanban, Calendar, Plus, type LucideIcon } from "lucide-react";
import { ehTelaDeFluxo, periodoDaUrl } from "@/lib/navegacao";

// Duas abas de cada lado do "+": o menu fica simétrico e cada aba tem ~70px num celular de 360px.
// Tarefas e Compras não têm aba própria: vivem dentro de Projetos (ver AbasProjetos), por isso `tambem`.
// `periodo`: a tela filtra por mês/ano, então o link leva o mês que a pessoa estava vendo.
type Aba = { href: string; label: string; icon: LucideIcon; tambem?: string[]; periodo?: boolean };
type Periodo = { mes: number; ano: number };

const ESQUERDA: Aba[] = [
  { href: "/dashboard", label: "Início", icon: LayoutDashboard, periodo: true },
  { href: "/lancamentos", label: "Extrato", icon: Receipt, periodo: true },
];

const DIREITA: Aba[] = [
  { href: "/orcamento", label: "Planejar", icon: Calendar, periodo: true },
  { href: "/projetos", label: "Projetos", icon: FolderKanban, tambem: ["/tarefas", "/compras"] },
];

function TabLink({ aba, pathname, periodo }: { aba: Aba; pathname: string; periodo: Periodo | null }) {
  const Icon = aba.icon;
  const active = pathname.startsWith(aba.href) || !!aba.tambem?.some((p) => pathname.startsWith(p));
  const href = aba.periodo && periodo ? `${aba.href}?mes=${periodo.mes}&ano=${periodo.ano}` : aba.href;
  return (
    <Link
      href={href}
      className={`tab-item${active ? " active" : ""}`}
      aria-current={active ? "page" : undefined}
    >
      <span className="tab-icon">
        <Icon className="icon" size={22} aria-hidden />
      </span>
      <span className="label">{aba.label}</span>
    </Link>
  );
}

export function TabBar() {
  const pathname = usePathname();
  const params = useSearchParams();

  // O menu fica montado entre as telas, então guarda o último mês visto: ir de Início (setembro)
  // para Projetos e voltar não "pula" para o mês atual. Valor derivado da URL, sem armazenamento.
  const daUrl = periodoDaUrl(params.get("mes"), params.get("ano"));
  const [lembrado, setLembrado] = useState<Periodo | null>(null);
  if (daUrl && (daUrl.mes !== lembrado?.mes || daUrl.ano !== lembrado?.ano)) setLembrado(daUrl);
  const periodo = daUrl ?? lembrado;

  return (
    <nav className="tab-bar" aria-label="Principal" data-foco={ehTelaDeFluxo(pathname) || undefined}>
      {ESQUERDA.map((aba) => (
        <TabLink key={aba.href} aba={aba} pathname={pathname} periodo={periodo} />
      ))}
      <div className="tab-add-wrap">
        <Link href="/lancamentos/novo" className="tab-add">
          <Plus size={26} aria-hidden />
          <span className="tab-add-texto">Lançar</span>
        </Link>
      </div>
      {DIREITA.map((aba) => (
        <TabLink key={aba.href} aba={aba} pathname={pathname} periodo={periodo} />
      ))}
    </nav>
  );
}
