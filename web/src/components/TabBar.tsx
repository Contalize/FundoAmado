"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { LayoutDashboard, LayoutGrid, Receipt, Plus, SlidersHorizontal, UserRound, type LucideIcon } from "lucide-react";
import { ehTelaDeFluxo, periodoDaUrl } from "@/lib/navegacao";
import { MODULOS, MODULOS_PATH, type ModuloId } from "@/lib/modulos";
import { ICONE_DO_MODULO } from "@/components/modulos/icones";

// Celular: Início e Extrato de um lado do "+", o primeiro módulo ativo e "Mais" do outro (simétrico, ~70px por aba
// num celular de 360px). Os demais módulos ficam no "Mais"; no desktop a barra lateral mostra todos e não tem "Mais":
// o que ele guardava além dos módulos (escolher módulos, conta) fica no rodapé da barra lateral.
// `periodo`: a tela filtra por mês/ano, então o link leva o mês que a pessoa estava vendo.
type Aba = { href: string; label: string; icon: LucideIcon; periodo?: boolean };
type Periodo = { mes: number; ano: number };

const ESQUERDA: Aba[] = [
  { href: "/dashboard", label: "Início", icon: LayoutDashboard, periodo: true },
  { href: "/lancamentos", label: "Extrato", icon: Receipt, periodo: true },
];
const MAIS: Aba = { href: "/mais", label: "Mais", icon: LayoutGrid };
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
        <Icon className="icon" size={22} aria-hidden />
      </span>
      <span className="label">{aba.label}</span>
    </Link>
  );
}

export function TabBar({ modulos }: { modulos: ModuloId[] }) {
  const pathname = usePathname();
  const params = useSearchParams();

  // O menu fica montado entre as telas, então guarda o último mês visto: ir de Início (setembro)
  // para Projetos e voltar não "pula" para o mês atual. Valor derivado da URL, sem armazenamento.
  const daUrl = periodoDaUrl(params.get("mes"), params.get("ano"));
  const [lembrado, setLembrado] = useState<Periodo | null>(null);
  if (daUrl && (daUrl.mes !== lembrado?.mes || daUrl.ano !== lembrado?.ano)) setLembrado(daUrl);
  const periodo = daUrl ?? lembrado;

  const abasDosModulos = MODULOS.filter((m) => modulos.includes(m.id)).map((m) => ({
    href: m.href,
    label: m.label,
    icon: ICONE_DO_MODULO[m.id],
    periodo: m.periodo,
  }));
  const noMais = pathname.startsWith(MAIS.href) || pathname.startsWith(MODULOS_PATH);
  // No celular, quem está num módulo que não cabe na barra vê o "Mais" marcado (só no celular: no desktop o próprio
  // módulo aparece marcado na barra lateral).
  const maisNoCelular = !noMais && abasDosModulos.slice(1).some((a) => pathname.startsWith(a.href));

  return (
    <nav className="tab-bar" aria-label="Principal" data-foco={ehTelaDeFluxo(pathname) || undefined}>
      {ESQUERDA.map((aba) => (
        <TabLink key={aba.href} aba={aba} ativa={pathname.startsWith(aba.href)} periodo={periodo} />
      ))}
      <div className="tab-add-wrap">
        <Link href="/lancamentos/novo" className="tab-add">
          <Plus size={26} aria-hidden />
          <span className="tab-add-texto">Lançar</span>
        </Link>
      </div>
      {abasDosModulos.map((aba, i) => (
        <TabLink
          key={aba.href}
          aba={aba}
          ativa={pathname.startsWith(aba.href)}
          periodo={periodo}
          classe={i > 0 ? " tab-item--desktop" : ""}
        />
      ))}
      <TabLink
        aba={MAIS}
        ativa={noMais}
        periodo={periodo}
        classe={` tab-item--celular${maisNoCelular ? " tab-item--mais-celular" : ""}`}
      />
      {/* Só no desktop (no celular estes dois ficam dentro do "Mais"). */}
      <div className="tab-rodape">
        {RODAPE.map((aba) => (
          <TabLink key={aba.href} aba={aba} ativa={pathname.startsWith(aba.href)} periodo={periodo} />
        ))}
      </div>
    </nav>
  );
}
