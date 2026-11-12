"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  Heart,
  Home,
  LayoutDashboard,
  Receipt,
  ShoppingCart,
  SlidersHorizontal,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { FabAcoesRapidas } from "@/components/FabAcoesRapidas";
import { ICONE_DO_MODULO } from "@/components/modulos/icones";
import { MODULOS, MODULOS_PATH, type ModuloId } from "@/lib/modulos";
import { ehTelaDeFluxo, periodoDaUrl } from "@/lib/navegacao";

type Aba = {
  href: string;
  label: string;
  icon: LucideIcon;
  periodo?: boolean;
  rotasExtras?: string[];
};
type Periodo = { mes: number; ano: number };

const ESQUERDA: Aba[] = [
  { href: "/dashboard", label: "Início", icon: LayoutDashboard, periodo: true },
  { href: "/lancamentos", label: "Finanças", icon: Receipt, periodo: true, rotasExtras: ["/orcamento"] },
];

const DIREITA: Aba[] = [
  { href: "/compras", label: "Mercado", icon: ShoppingCart },
  { href: "/casa", label: "Casa", icon: Home, rotasExtras: ["/projetos", "/tarefas"] },
  { href: "/casal", label: "Casal", icon: Heart, rotasExtras: ["/mais"] },
];

const RODAPE: Aba[] = [
  { href: MODULOS_PATH, label: "Escolher módulos", icon: SlidersHorizontal },
  { href: "/conta", label: "Conta, família e privacidade", icon: UserRound },
];

function TabLink({
  aba,
  ativa,
  periodo,
  classe = "",
}: {
  aba: Aba;
  ativa: boolean;
  periodo: Periodo | null;
  classe?: string;
}) {
  const Icon = aba.icon;
  const href = aba.periodo && periodo ? `${aba.href}?mes=${periodo.mes}&ano=${periodo.ano}` : aba.href;
  return (
    <Link
      href={href}
      className={`tab-item${ativa ? " active" : ""}${classe}`}
      aria-current={ativa ? "page" : undefined}
    >
      <span className="tab-icon">
        <Icon className="icon" size={20} aria-hidden />
      </span>
      <span className="label">{aba.label}</span>
    </Link>
  );
}

export function TabBar({ modulos }: { modulos: ModuloId[] }) {
  const pathname = usePathname();
  const params = useSearchParams();

  const daUrl = periodoDaUrl(params.get("mes"), params.get("ano"));
  const [lembrado, setLembrado] = useState<Periodo | null>(null);
  if (daUrl && (daUrl.mes !== lembrado?.mes || daUrl.ano !== lembrado?.ano)) setLembrado(daUrl);
  const periodo = daUrl ?? lembrado;

  // Módulos extras da Sidebar Desktop (ex.: Planejar, Projetos, Tarefas); Mercado já está nas 5 abas principais.
  const abasDesktopExtras = MODULOS.filter((m) => m.id !== "mercado" && modulos.includes(m.id)).map((m) => ({
    href: m.href,
    label: m.label,
    icon: ICONE_DO_MODULO[m.id],
    periodo: m.periodo,
  }));

  const estaAtiva = (aba: Aba) =>
    pathname.startsWith(aba.href) || (aba.rotasExtras?.some((r) => pathname.startsWith(r)) ?? false);

  return (
    <nav className="tab-bar" aria-label="Principal" data-foco={ehTelaDeFluxo(pathname) || undefined}>
      {ESQUERDA.map((aba) => (
        <TabLink key={aba.href} aba={aba} ativa={estaAtiva(aba)} periodo={periodo} />
      ))}

      <FabAcoesRapidas />

      {DIREITA.map((aba) => (
        <TabLink key={aba.href} aba={aba} ativa={estaAtiva(aba)} periodo={periodo} />
      ))}

      {/* No desktop a barra lateral mostra também os módulos dedicados (Planejar, Projetos, Tarefas). */}
      {abasDesktopExtras.map((aba) => (
        <TabLink
          key={aba.href}
          aba={aba}
          ativa={pathname.startsWith(aba.href)}
          periodo={periodo}
          classe=" tab-item--desktop"
        />
      ))}

      {/* Rodapé da barra lateral no desktop. */}
      <div className="tab-rodape">
        {RODAPE.map((aba) => (
          <TabLink key={aba.href} aba={aba} ativa={pathname.startsWith(aba.href)} periodo={periodo} />
        ))}
      </div>
    </nav>
  );
}
