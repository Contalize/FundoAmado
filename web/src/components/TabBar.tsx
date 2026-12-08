"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { LayoutDashboard, LayoutGrid, Receipt, SlidersHorizontal, UserRound, type LucideIcon } from "lucide-react";
import { FabAcoesRapidas } from "@/components/FabAcoesRapidas";
import { ICONE_DO_MODULO } from "@/components/modulos/icones";
import { MODULOS, MODULOS_PATH, moduloNaBarra, type ModuloId } from "@/lib/modulos";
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
  { href: "/lancamentos", label: "Finanças", icon: Receipt, periodo: true, rotasExtras: ["/cartoes"] },
];

// Celular: Início e Finanças de um lado do "+", o módulo da vaga (moduloNaBarra) e "Mais" do outro. A barra segue a
// escolha de módulos (decisão de 12/11/2026): Casa e Casal só aparecem para quem os ligar. No desktop a barra lateral
// mostra todos os módulos ligados e não tem "Mais".
const MAIS: Aba = { href: "/mais", label: "Mais", icon: LayoutGrid };

// Conta (categorias, contas, convites) se usa mais que escolher módulos: vem antes.
const RODAPE: Aba[] = [
  { href: "/conta", label: "Conta, família e privacidade", icon: UserRound },
  { href: MODULOS_PATH, label: "Escolher módulos", icon: SlidersHorizontal },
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

export function TabBar({ modulos, emFamilia }: { modulos: ModuloId[]; emFamilia: Promise<boolean> }) {
  const pathname = usePathname();
  const params = useSearchParams();

  const daUrl = periodoDaUrl(params.get("mes"), params.get("ano"));
  const [lembrado, setLembrado] = useState<Periodo | null>(null);
  if (daUrl && (daUrl.mes !== lembrado?.mes || daUrl.ano !== lembrado?.ano)) setLembrado(daUrl);
  const periodo = daUrl ?? lembrado;

  const naBarra = moduloNaBarra(modulos);
  const abasDosModulos = MODULOS.filter((m) => modulos.includes(m.id)).map((m) => ({
    id: m.id,
    href: m.href,
    label: m.label,
    icon: ICONE_DO_MODULO[m.id],
    periodo: m.periodo,
  }));

  const estaAtiva = (aba: Aba) =>
    pathname.startsWith(aba.href) || (aba.rotasExtras?.some((r) => pathname.startsWith(r)) ?? false);
  const noMais = pathname.startsWith(MAIS.href) || pathname.startsWith(MODULOS_PATH);
  // No celular, quem está num módulo que não cabe na barra ou em subpáginas de Conta/Cartões vê o "Mais" marcado.
  const maisNoCelular =
    !noMais &&
    (MODULOS.some((m) => m.id !== naBarra && pathname.startsWith(m.href)) ||
      ["/conta", "/convites"].some((r) => pathname.startsWith(r)));

  return (
    <nav className="tab-bar" aria-label="Principal" data-foco={ehTelaDeFluxo(pathname) || undefined}>
      {ESQUERDA.map((aba) => (
        <TabLink key={aba.href} aba={aba} ativa={estaAtiva(aba)} periodo={periodo} />
      ))}

      <FabAcoesRapidas emFamilia={emFamilia} />

      {abasDosModulos.map((aba) => (
        <TabLink
          key={aba.href}
          aba={aba}
          ativa={pathname.startsWith(aba.href)}
          periodo={periodo}
          classe={aba.id === naBarra ? "" : " tab-item--desktop"}
        />
      ))}
      <TabLink
        aba={MAIS}
        ativa={noMais || maisNoCelular}
        periodo={periodo}
        classe={` tab-item--celular${maisNoCelular ? " tab-item--mais-celular" : ""}`}
      />

      {/* Rodapé da barra lateral no desktop. */}
      <div className="tab-rodape">
        {RODAPE.map((aba) => (
          <TabLink key={aba.href} aba={aba} ativa={pathname.startsWith(aba.href)} periodo={periodo} />
        ))}
      </div>
    </nav>
  );
}
