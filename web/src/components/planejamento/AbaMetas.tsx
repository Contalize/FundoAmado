import { createClient } from "@/lib/supabase/server";
import { unwrap } from "@/lib/consulta";
import { hojeSP } from "@/lib/periodo";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { aporteSugerido, textoAporte } from "@/lib/metas";
import { marcosDeMeta, valorAporteDoMes } from "@/lib/baldes";
import { guardarNaMeta } from "@/app/(app)/orcamento/actions";
import { atualizarMeta, criarMeta, excluirMeta } from "@/app/(app)/projetos/actions";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { EscopoField } from "@/components/projetos/EscopoField";
import { Progresso } from "@/components/projetos/Progresso";
import type { HouseholdContext } from "@/lib/household";
import type { Meta, Projeto } from "@/lib/supabase/types";

// Metas de economia: quanto guardar, até quando, e quanto separar por mês para chegar lá.
export async function AbaMetas({ ctx }: { ctx: HouseholdContext }) {
  const escopoLabel = (r: { resp_type: string }) => (r.resp_type === "casal" ? ctx.householdName : "Só eu");
  const supabase = await createClient();
  const [resMetas, resProjetos] = await Promise.all([
    supabase
      .from("metas")
      .select("*")
      .eq("household_id", ctx.householdId)
      .order("created_at")
      .returns<Meta[]>(),
    supabase
      .from("projetos")
      .select("*")
      .eq("household_id", ctx.householdId)
      .order("created_at")
      .returns<Projeto[]>(),
  ]);
  const metas = unwrap(resMetas);
  const projetos = unwrap(resProjetos);
  const nomeProjeto = new Map(projetos.map((p) => [p.id, `${p.icone} ${p.nome}`]));
  const hoje = hojeSP();

  return (
    <>
      {metas.length === 0 ? (
        <div className="empty">
          <p>Nenhuma meta ainda. Defina quanto quer guardar e até quando: o app diz quanto separar por mês.</p>
        </div>
      ) : (
        <div className="metas-grid">
          {metas.map((m) => {
            const pct = (m.valor_atual / m.valor_alvo) * 100;
            const aporte = aporteSugerido(m.valor_alvo, m.valor_atual, m.data_alvo, hoje);
            const valorAporteRapido = valorAporteDoMes(aporte, m.valor_alvo, m.valor_atual);
            const marcos = marcosDeMeta(pct);
            return (
              <div className="card" key={m.id}>
                <div className="bar-head">
                  <span className="bar-head-nome">
                    {m.icone} {m.titulo}
                  </span>
                  <span className="bar-head-valor">
                    {fmtBRL(m.valor_atual)} <span>/ {fmtBRL(m.valor_alvo)} · {Math.floor(pct)}%</span>
                  </span>
                </div>
                <Progresso pct={pct} />
                <div
                  aria-label="Marcos de conquista da meta"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 6,
                    margin: "6px 0 8px",
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                >
                  {marcos.map((marco) => (
                    <span
                      key={marco.percentual}
                      style={{
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: marco.atingido
                          ? "var(--casal-soft, rgba(16, 185, 129, 0.14))"
                          : marco.proximo
                            ? "rgba(245, 158, 11, 0.14)"
                            : "var(--surface-2, rgba(0, 0, 0, 0.05))",
                        color: marco.atingido
                          ? "var(--casal)"
                          : marco.proximo
                            ? "var(--amber)"
                            : "var(--ink-3)",
                      }}
                    >
                      {marco.atingido ? "✓ " : ""}
                      {marco.percentual}%{marco.percentual === 100 && marco.atingido ? " 🎉" : ""}
                    </span>
                  ))}
                </div>
                <p className="list-meta">
                  {[
                    escopoLabel(m),
                    m.projeto_id ? nomeProjeto.get(m.projeto_id) : undefined,
                    m.data_alvo ? `até ${fmtDataBR(m.data_alvo)}` : undefined,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <p className={`meta-aporte ${aporte.tipo}`}>{textoAporte(aporte)}</p>
                {valorAporteRapido > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <ActionButton
                      className="row-action-btn pago"
                      label={`Guardar aporte do mês (${fmtBRL(valorAporteRapido)})`}
                      okMsg={`Aporte de ${fmtBRL(valorAporteRapido)} guardado em ${m.titulo} e registrado no extrato.`}
                      action={guardarNaMeta.bind(null, m.id, valorAporteRapido)}
                    />
                  </div>
                )}
                <ActionForm action={atualizarMeta.bind(null, m.id)} style={{ marginTop: 8 }}>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      name="valorAtual"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0,00"
                      required
                      aria-label={`Valor guardado em ${m.titulo} (R$)`}
                      defaultValue={m.valor_atual.toFixed(2).replace(".", ",")}
                      className="form-control"
                    />
                    <button type="submit" className="row-action-btn pago">
                      Atualizar
                    </button>
                  </div>
                </ActionForm>
                <div className="row-actions">
                  <ActionButton
                    className="row-action-btn excluir"
                    label="Excluir"
                    confirmMsg="Excluir esta meta?"
                    action={excluirMeta.bind(null, m.id)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      <details className="card">
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova meta</summary>
        <ActionForm action={criarMeta} resetOnSuccess style={{ marginTop: 14 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="meta-titulo">
              Título
            </label>
            <input id="meta-titulo" name="titulo" required maxLength={80} className="form-control" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="meta-icone">
              Ícone <span>(opcional, um emoji)</span>
            </label>
            <input id="meta-icone" name="icone" maxLength={8} placeholder="🎯" className="form-control" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="meta-alvo">
              Valor alvo (R$)
            </label>
            <input
              id="meta-alvo"
              name="valorAlvo"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              required
              className="form-control"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="meta-atual">
              Já guardado (R$)
            </label>
            <input
              id="meta-atual"
              name="valorAtual"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              className="form-control"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="meta-data">
              Data alvo <span>(com ela o app calcula quanto guardar por mês)</span>
            </label>
            <input id="meta-data" name="dataAlvo" type="date" className="form-control" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="meta-projeto">
              Projeto <span>(opcional; precisa ter o mesmo responsável)</span>
            </label>
            <select id="meta-projeto" name="projetoId" defaultValue="" className="form-control">
              <option value="">Sem projeto</option>
              {projetos
                .filter((p) => p.status === "Ativo")
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.icone} {p.nome} ({escopoLabel(p)})
                  </option>
                ))}
            </select>
          </div>
          <EscopoField id="meta-escopo" familia={ctx.householdName} />
          <button type="submit" className="btn-submit">
            Criar meta
          </button>
        </ActionForm>
      </details>
    </>
  );
}
