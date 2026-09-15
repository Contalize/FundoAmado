"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CreditCard,
  FolderKanban,
  Calendar,
  CheckSquare,
  Mail,
  Plus,
} from "lucide-react";

const TABS = [
  { href: "/dashboard", label: "Início", icon: LayoutDashboard },
  { href: "/historico", label: "Contas", icon: CreditCard },
  { href: "/projetos", label: "Projetos", icon: FolderKanban },
] as const;

const TABS_RIGHT = [
  { href: "/orcamento", label: "Planej.", icon: Calendar },
  { href: "/tarefas", label: "Tarefas", icon: CheckSquare },
  { href: "/convites", label: "Convites", icon: Mail },
] as const;

function TabLink({
  href,
  label,
  icon: Icon,
  active,
}: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  active: boolean;
}) {
  return (
    <Link href={href} className={`tab-item${active ? " active" : ""}`}>
      <Icon className="icon" size={22} />
      <span className="label">{label}</span>
    </Link>
  );
}

export function TabBar() {
  const pathname = usePathname();

  return (
    <div className="tab-bar">
      {TABS.map((tab) => (
        <TabLink key={tab.href} {...tab} active={pathname.startsWith(tab.href)} />
      ))}
      <div className="tab-add-wrap">
        <button className="tab-add" disabled title="Lançamento rápido — em breve">
          <Plus size={28} />
        </button>
      </div>
      {TABS_RIGHT.map((tab) => (
        <TabLink key={tab.href} {...tab} active={pathname.startsWith(tab.href)} />
      ))}
    </div>
  );
}
