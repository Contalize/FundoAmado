import type { Metadata } from "next";
import { TituloDaPagina } from "@/components/TituloDaPagina";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { todasAsLinhas, unwrap } from "@/lib/consulta";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { hojeSP } from "@/lib/periodo";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { AbasProjetos } from "@/components/projetos/AbasProjetos";
import { EscopoField } from "@/components/projetos/EscopoField";
import { Progresso } from "@/components/projetos/Progresso";
import type { Lancamento, Projeto } from "@/lib/supabase/types";
import { criarProjeto, excluirProjeto } from "./actions";

const escopoLabel = (r: { resp_type: string }) => (r.resp_type === "casal" ? "Casal" : "Só eu");

export const metadata: Metadata = { title: "Projetos" };

export default async function ProjetosPage() {
  const ctx = await exigirHousehold();

  const supabase = await createClient();
  const [resProjetos, ligados] = await Promise.all([
    supabase
      .from("projetos")
      .select("*")
      .eq("household_id", ctx.householdId)
      .order("created_at")
      .returns<Projeto[]>(),
    // Gasto do projeto = soma das despesas ligadas (calculado, nunca gravado).
    // Em páginas: o banco corta em ~1000 linhas sem avisar e o gasto de um projeto não pode somar só parte.
    todasAsLinhas<Pick<Lancamento, "projeto_id" | "valor">>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("projeto_id, valor")
        .eq("household_id", ctx.householdId)
        .eq("tipo", "Despesa")
        .not("projeto_id", "is", null)
        .order("id")
        .range(de, ate)
        .returns<Pick<Lancamento, "projeto_id" | "valor">[]>(),
    ),
  ]);

  const lista = unwrap(resProjetos);
  const gasto = new Map<string, number>();
  for (const l of ligados) {
    if (l.projeto_id) gasto.set(l.projeto_id, (gasto.get(l.projeto_id) ?? 0) + l.valor);
  }
  const ativos = lista.filter((p) => p.status !== "Concluído");
  const concluidos = lista.filter((p) => p.status === "Concluído");
  const hoje = hojeSP();

  const cartao = (p: Projeto) => {
    const g = gasto.get(p.id) ?? 0;
    const prazoVencido = p.status === "Ativo" && !!p.data_limite && p.data_limite < hoje;
    return (
      <div className="card" key={p.id} style={{ opacity: p.status === "Concluído" ? 0.7 : 1 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>
              {p.icone} {p.nome}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
              {escopoLabel(p)}
              {p.status === "Concluído" && " · Concluído"}
              {p.data_limite && ` · até ${fmtDataBR(p.data_limite)}`}
              {prazoVencido && (
                <span style={{ color: "var(--red)", fontWeight: 700 }}> · Prazo vencido</span>
              )}
            </div>
          </div>
          <div style={{ textAlign: "right", flexShrink: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 15 }}>{fmtBRL(g)}</div>
            {p.orcamento_total > 0 && (
              <div style={{ fontSize: 11, color: "var(--ink-3)" }}>de {fmtBRL(p.orcamento_total)}</div>
            )}
          </div>
        </div>
        {p.orcamento_total > 0 && (
          <Progresso pct={(g / p.orcamento_total) * 100} alerta={g > p.orcamento_total} />
        )}
        <div className="row-actions">
          <Link href={`/projetos/${p.id}`} className="row-action-btn">
            Abrir
          </Link>
          <ActionButton
            className="row-action-btn excluir"
            label="Excluir"
            confirmMsg="Excluir este projeto? Etapas e cotações serão apagadas; lançamentos e metas ligados são mantidos, sem o vínculo."
            action={excluirProjeto.bind(null, p.id)}
          />
        </div>
      </div>
    );
  };

  return (
    <>
      <TituloDaPagina>Projetos</TituloDaPagina>
      <AbasProjetos atual="projetos" />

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

      <details className="card">
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Novo projeto</summary>
        <ActionForm action={criarProjeto} resetOnSuccess style={{ marginTop: 14 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="proj-nome">
              Nome
            </label>
            <input id="proj-nome" name="nome" required maxLength={80} className="form-control" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="proj-icone">
              Ícone <span>(opcional, um emoji)</span>
            </label>
            <input id="proj-icone" name="icone" maxLength={8} placeholder="📁" className="form-control" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="proj-orcamento">
              Orçamento total (R$)
            </label>
            <input
              id="proj-orcamento"
              name="orcamento"
              type="number"
              min={0}
              step="0.01"
              inputMode="decimal"
              defaultValue={0}
              className="form-control"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="proj-limite">
              Data limite <span>(opcional)</span>
            </label>
            <input id="proj-limite" name="dataLimite" type="date" className="form-control" />
          </div>
          <EscopoField id="proj-escopo" />
          <button type="submit" className="btn-submit">
            Criar projeto
          </button>
        </ActionForm>
      </details>
    </>
  );
}
