import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { exigirHousehold } from "@/lib/household";
import { MODULOS } from "@/lib/modulos";
import { ICONE_DO_MODULO } from "@/components/modulos/icones";
import { PageHead } from "@/components/PageHead";

export const metadata: Metadata = { title: "Mais" };

// Todos os módulos que a pessoa escolheu, cada um com a sua página. No celular só o primeiro cabe na barra de baixo.
export default async function MaisPage() {
  const ctx = await exigirHousehold();
  const ativos = MODULOS.filter((m) => ctx.modulos.includes(m.id));
  const ocultos = MODULOS.filter((m) => !ctx.modulos.includes(m.id));

  return (
    <>
      <PageHead titulo="Mais" />

      {ativos.length === 0 ? (
        <div className="empty">
          <p>Você está vendo só as finanças. Ligue planejamento, projetos, tarefas ou mercado quando quiser.</p>
        </div>
      ) : (
        <div className="modulos-grade">
          {ativos.map((m) => {
            const Icone = ICONE_DO_MODULO[m.id];
            return (
              <Link key={m.id} href={m.href} className="card modulo-card">
                <Icone className="modulo-card-icone" size={26} aria-hidden />
                <span className="modulo-card-nome">{m.label}</span>
                <span className="modulo-card-desc">{m.descricao}</span>
              </Link>
            );
          })}
        </div>
      )}

      <div className="card">
        <Link href="/modulos?voltar=mais" className="link-linha">
          Escolher módulos
          <span className="link-linha-fim">
            {ocultos.length > 0 && (ocultos.length === 1 ? "1 oculto" : `${ocultos.length} ocultos`)}
            <ChevronRight size={18} aria-hidden />
          </span>
        </Link>
        <Link href="/conta" className="link-linha">
          Conta, família e privacidade <ChevronRight size={18} aria-hidden />
        </Link>
      </div>
    </>
  );
}
