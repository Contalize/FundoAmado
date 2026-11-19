import type { Metadata } from "next";
import { PageHead } from "@/components/PageHead";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { todasAsLinhas, unwrap } from "@/lib/consulta";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { hojeSP } from "@/lib/periodo";
import { gastoPorProjeto, prazoPassou, proximaEtapaPorProjeto, SEM_GASTO } from "@/lib/projetos";
import { ActionButton } from "@/components/ActionButton";
import { FormNovoProjeto } from "@/components/projetos/FormNovoProjeto";
import { Progresso } from "@/components/projetos/Progresso";
import type { Lancamento, Projeto, ProjetoEtapa } from "@/lib/supabase/types";
import { concluirProjeto } from "./actions";

type LinhaGasto = Pick<Lancamento, "projeto_id" | "tipo" | "valor" | "status_pagamento">;
type EtapaAberta = Pick<ProjetoEtapa, "projeto_id" | "nome" | "pct_fisico" | "prazo">;

export const metadata: Metadata = { title: "Projetos" };

export default async function ProjetosPage() {
  const ctx = await exigirHousehold();

  const supabase = await createClient();
  const [resProjetos, ligados, resEtapas] = await Promise.all([
    supabase
      .from("projetos")
      .select("*")
      .eq("household_id", ctx.householdId)
      .order("created_at")
      .returns<Projeto[]>(),
    // Gasto do projeto = soma das despesas ligadas (calculado, nunca gravado).
    // Em páginas: o banco corta em ~1000 linhas sem avisar e o gasto de um projeto não pode somar só parte.
    todasAsLinhas<LinhaGasto>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("projeto_id, tipo, valor, status_pagamento")
        .eq("household_id", ctx.householdId)
        .eq("tipo", "Despesa")
        .not("projeto_id", "is", null)
        .order("id")
        .range(de, ate)
        .returns<LinhaGasto[]>(),
    ),
    // Só as etapas não concluídas: delas sai a "próxima etapa" de cada cartão.
    supabase
      .from("projeto_etapas")
      .select("projeto_id, nome, pct_fisico, prazo")
      .eq("household_id", ctx.householdId)
      .lt("pct_fisico", 100)
      .order("created_at")
      .returns<EtapaAberta[]>(),
  ]);

  const lista = unwrap(resProjetos);
  const gasto = gastoPorProjeto(ligados);
  const proxima = proximaEtapaPorProjeto(unwrap(resEtapas));
  const ativos = lista.filter((p) => p.status !== "Concluído");
  const concluidos = lista.filter((p) => p.status === "Concluído");
  const hoje = hojeSP();

  const cartao = (p: Projeto) => {
    const { aPagar, total } = gasto.get(p.id) ?? SEM_GASTO;
    const falta = p.orcamento_total - total;
    const passou = prazoPassou(p, hoje);
    const etapa = p.status === "Ativo" ? proxima.get(p.id) : undefined;
    return (
      <div className="card" key={p.id} style={{ opacity: p.status === "Concluído" ? 0.7 : 1 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              {p.icone} {p.nome}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
              {p.resp_type === "casal" ? ctx.householdName : "Só eu"}
              {p.status === "Concluído" && " · Concluído"}
              {p.data_limite && !passou && ` · até ${fmtDataBR(p.data_limite)}`}
            </div>
          </div>
          {p.orcamento_total > 0 && (
            <div style={{ textAlign: "right", flexShrink: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 15 }}>{Math.round((total / p.orcamento_total) * 100)}%</div>
              <div style={{ fontSize: 12, color: "var(--ink-3)" }}>de {fmtBRL(p.orcamento_total)}</div>
            </div>
          )}
        </div>
        {p.orcamento_total > 0 && <Progresso pct={(total / p.orcamento_total) * 100} alerta={falta < 0} />}
        <div style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 4, lineHeight: 1.5 }}>
          {/* Gasto = pago + a pagar; o "a pagar" à parte porque ainda não saiu da conta. */}
          <div>
            Gasto {fmtBRL(total)}
            {aPagar > 0 && ` (${fmtBRL(aPagar)} a pagar)`}
            {p.orcamento_total > 0 &&
              (falta >= 0 ? ` · faltam ${fmtBRL(falta)}` : ` · ${fmtBRL(-falta)} acima do orçamento`)}
          </div>
          {etapa && (
            <div>
              Próxima etapa: {etapa.nome}
              {etapa.prazo && ` · até ${fmtDataBR(etapa.prazo)}`}
            </div>
          )}
          {passou && p.data_limite && <div>O prazo passou em {fmtDataBR(p.data_limite)}. Concluir ou prorrogar?</div>}
        </div>
        {/* Excluir mora dentro do projeto ("Opções"): aqui um toque errado não apaga nada. */}
        <div className="row-actions">
          <Link href={`/projetos/${p.id}`} className="row-action-btn">
            Abrir
          </Link>
          {passou && (
            <>
              <ActionButton
                label="Concluir"
                ariaLabel={`Concluir o projeto ${p.nome}`}
                action={concluirProjeto.bind(null, p.id)}
              />
              <Link
                href={`/projetos/${p.id}#prazo`}
                className="row-action-btn"
                aria-label={`Prorrogar o prazo de ${p.nome}`}
              >
                Prorrogar
              </Link>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <PageHead titulo="Projetos" />

      {lista.length === 0 ? (
        <div className="empty">
          <p>Nenhum projeto ainda. Crie um para casamento, reforma, imóvel, viagem...</p>
        </div>
      ) : (
        <>
          {ativos.map(cartao)}
          {concluidos.length > 0 && (
            <details style={{ marginBottom: 14 }}>
              <summary
                style={{
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                  color: "var(--ink-2)",
                  padding: "4px 2px 12px",
                }}
              >
                Concluídos ({concluidos.length})
              </summary>
              {concluidos.map(cartao)}
            </details>
          )}
        </>
      )}

      <details className="card" open={lista.length === 0}>
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Novo projeto</summary>
        <FormNovoProjeto familia={ctx.householdName} />
      </details>
    </>
  );
}
