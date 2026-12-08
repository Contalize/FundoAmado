import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard, SlidersHorizontal, UserRound } from "lucide-react";
import { exigirHousehold } from "@/lib/household";
import { MODULOS, moduloNaBarra } from "@/lib/modulos";
import { ICONE_DO_MODULO } from "@/components/modulos/icones";
import { PageHead } from "@/components/PageHead";

export const metadata: Metadata = { title: "Mais" };

// Página do celular: primeiro os módulos que não couberam na barra de baixo (lá só entra um), depois a conta e
// escolher módulos, com o mesmo destaque. No desktop a barra lateral já mostra tudo isso e não tem "Mais".
export default async function MaisPage() {
  const ctx = await exigirHousehold();
  const ativos = MODULOS.filter((m) => ctx.modulos.includes(m.id));
  const ocultosLista = MODULOS.filter((m) => !ctx.modulos.includes(m.id));
  const naBarra = moduloNaBarra(ctx.modulos);
  const ocultos = ocultosLista.length;
  const contagem = ocultos === 0 ? "" : ` (${ocultos} ${ocultos === 1 ? "oculto" : "ocultos"})`;

  return (
    <>
      <PageHead titulo="Mais" />

      <div className="modulos-grade">
        {ativos
          .filter((m) => m.id !== naBarra)
          .map((m) => {
            const Icone = ICONE_DO_MODULO[m.id];
            return (
              <Link key={m.id} href={m.href} className="card modulo-card">
                <Icone className="modulo-card-icone" size={26} aria-hidden />
                <span className="modulo-card-nome">{m.label}</span>
                <span className="modulo-card-desc">{m.descricao}</span>
              </Link>
            );
          })}

        <Link href="/cartoes" className="card modulo-card">
          <CreditCard className="modulo-card-icone" size={26} aria-hidden />
          <span className="modulo-card-nome">Cartões e faturas</span>
          <span className="modulo-card-desc">Quando fecha e vence cada fatura, o que já foi gasto nela e o limite que sobra.</span>
        </Link>
        <Link href="/conta" className="card modulo-card">
          <UserRound className="modulo-card-icone" size={26} aria-hidden />
          <span className="modulo-card-nome">Conta, família e privacidade</span>
          <span className="modulo-card-desc">Categorias, contas, cartões e formas de pagamento, família e convites, nome e senha.</span>
        </Link>
        <Link href="/modulos?voltar=mais" className="card modulo-card">
          <SlidersHorizontal className="modulo-card-icone" size={26} aria-hidden />
          <span className="modulo-card-nome">Escolher módulos</span>
          <span className="modulo-card-desc">
            {ativos.length === 0
              ? "Você está vendo só as finanças. Ligue outros módulos quando quiser."
              : `Ligue ou desligue o que aparece no menu${contagem}. Ocultar não apaga nada.`}
          </span>
        </Link>
      </div>

      {ocultosLista.length > 0 && (
        <>
          <h2 className="section-title" style={{ marginTop: 18 }}>
            Outros módulos disponíveis
          </h2>
          <div className="modulos-grade">
            {ocultosLista.map((m) => {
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
        </>
      )}
    </>
  );
}
