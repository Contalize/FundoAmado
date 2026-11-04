import type { Metadata } from "next";
import { TituloDaPagina } from "@/components/TituloDaPagina";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { todasAsLinhas, unwrap } from "@/lib/consulta";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { hojeSP } from "@/lib/periodo";
import { ehUuid } from "@/lib/form";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { Progresso } from "@/components/projetos/Progresso";
import type {
  Lancamento,
  Projeto,
  ProjetoEtapa,
  ProjetoFornecedor,
} from "@/lib/supabase/types";
import {
  aprovarFornecedor,
  atualizarEtapa,
  criarEtapa,
  criarFornecedor,
  editarProjeto,
  excluirEtapa,
  excluirFornecedor,
} from "../actions";

type Aba = "etapas" | "fornecedores" | "lancamentos";
const ABAS: { id: Aba; label: string }[] = [
  { id: "etapas", label: "Etapas" },
  { id: "fornecedores", label: "Fornecedores" },
  { id: "lancamentos", label: "Lançamentos" },
];

type LancamentoLinha = Pick<Lancamento, "id" | "data" | "descricao" | "valor" | "tipo">;

// O status da etapa é derivado do andamento físico (não há coluna de status).
function statusEtapa(pct: number): string {
  if (pct >= 100) return "Concluída";
  return pct > 0 ? "Em andamento" : "Planejada";
}

const COR_COTACAO = {
  Aprovada: "var(--casal)",
  Recusada: "var(--ink-3)",
  Pendente: "var(--amber)",
} as const;

export const metadata: Metadata = { title: "Projeto" };

export default async function ProjetoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string }>;
}) {
  const { id } = await params;
  if (!ehUuid(id)) notFound();
  const sp = await searchParams;
  const ctx = await exigirHousehold();
  const aba: Aba = ABAS.some((a) => a.id === sp.aba) ? (sp.aba as Aba) : "etapas";

  const supabase = await createClient();
  const [resProjeto, resEtapas, resFornecedores, linhas] = await Promise.all([
    supabase
      .from("projetos")
      .select("*")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .maybeSingle<Projeto>(),
    supabase
      .from("projeto_etapas")
      .select("*")
      .eq("projeto_id", id)
      .eq("household_id", ctx.householdId)
      .order("created_at")
      .returns<ProjetoEtapa[]>(),
    supabase
      .from("projeto_fornecedores")
      .select("*")
      .eq("projeto_id", id)
      .eq("household_id", ctx.householdId)
      .order("valor")
      .returns<ProjetoFornecedor[]>(),
    // Em páginas: o gasto do projeto soma todos os lançamentos ligados, e o banco corta em ~1000 sem avisar.
    todasAsLinhas<LancamentoLinha>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("id, data, descricao, valor, tipo")
        .eq("projeto_id", id)
        .eq("household_id", ctx.householdId)
        .order("data", { ascending: false })
        .order("id")
        .range(de, ate)
        .returns<LancamentoLinha[]>(),
    ),
  ]);

  // maybeSingle: null é "não existe/não é seu" de verdade (não erro de leitura) -> 404, não boundary.
  const projeto = unwrap(resProjeto);
  if (!projeto) notFound();

  const etapas = unwrap(resEtapas);
  const fornecedores = unwrap(resFornecedores);
  const gasto = linhas.filter((l) => l.tipo === "Despesa").reduce((s, l) => s + l.valor, 0);
  const restante = projeto.orcamento_total - gasto;

  // Cotações competem por "item" dentro do projeto (aprovar uma recusa as outras do item).
  const grupos = new Map<string, ProjetoFornecedor[]>();
  for (const f of fornecedores) {
    const chave = f.item.trim().toLowerCase();
    grupos.set(chave, [...(grupos.get(chave) ?? []), f]);
  }

  return (
    <>
      <TituloDaPagina>{projeto.nome}</TituloDaPagina>
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 16 }}>
              {projeto.icone} {projeto.nome}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
              {projeto.resp_type === "casal" ? ctx.householdName : "Só eu"}
              {projeto.status === "Concluído" && " · Concluído"}
              {projeto.data_limite && ` · até ${fmtDataBR(projeto.data_limite)}`}
              {projeto.status === "Ativo" && !!projeto.data_limite && projeto.data_limite < hojeSP() && (
                <span style={{ color: "var(--red)", fontWeight: 700 }}> · Prazo vencido</span>
              )}
            </div>
          </div>
          <Link href="/projetos" className="row-action-btn" style={{ alignSelf: "flex-start" }}>
            Voltar
          </Link>
        </div>
        <div className="kpi-grid" style={{ marginTop: 14, marginBottom: 0 }}>
          <div className="kpi">
            <div className="kpi-label">Gasto</div>
            <div className="kpi-val">{fmtBRL(gasto)}</div>
          </div>
          <div className={`kpi ${projeto.orcamento_total > 0 && restante < 0 ? "despesa" : ""}`}>
            <div className="kpi-label">{restante < 0 ? "Estourou" : "Restante"}</div>
            <div className="kpi-val">
              {projeto.orcamento_total > 0 ? fmtBRL(Math.abs(restante)) : "—"}
            </div>
            <div className="kpi-sub">de {fmtBRL(projeto.orcamento_total)}</div>
          </div>
        </div>
        {projeto.orcamento_total > 0 && (
          <Progresso pct={(gasto / projeto.orcamento_total) * 100} alerta={restante < 0} />
        )}

        <details style={{ marginTop: 12 }}>
          <summary style={{ fontWeight: 600, fontSize: 12, cursor: "pointer", color: "var(--ink-2)" }}>
            Editar projeto
          </summary>
          <ActionForm action={editarProjeto.bind(null, id)} style={{ marginTop: 12 }}>
            <p style={{ fontSize: 12, color: "var(--ink-3)", margin: "0 0 12px" }}>
              O responsável ({ctx.householdName} ou só eu) não muda; para trocar, crie outro projeto.
            </p>
            <div className="form-group">
              <label className="form-label" htmlFor="ed-nome">
                Nome
              </label>
              <input
                id="ed-nome"
                name="nome"
                required
                maxLength={80}
                defaultValue={projeto.nome}
                className="form-control"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="ed-icone">
                Ícone
              </label>
              <input
                id="ed-icone"
                name="icone"
                maxLength={8}
                defaultValue={projeto.icone}
                className="form-control"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="ed-orcamento">
                Orçamento total (R$)
              </label>
              <input
                id="ed-orcamento"
                name="orcamento"
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                defaultValue={projeto.orcamento_total.toFixed(2)}
                className="form-control"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="ed-limite">
                Data limite <span>(opcional)</span>
              </label>
              <input
                id="ed-limite"
                name="dataLimite"
                type="date"
                defaultValue={projeto.data_limite ?? ""}
                className="form-control"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="ed-status">
                Status
              </label>
              <select id="ed-status" name="status" defaultValue={projeto.status} className="form-control">
                <option value="Ativo">Ativo</option>
                <option value="Concluído">Concluído</option>
              </select>
            </div>
            <button type="submit" className="btn-submit">
              Salvar alterações
            </button>
          </ActionForm>
        </details>
      </div>

      <nav className="plan-pill-bar" aria-label="Seções do projeto">
        {ABAS.map((a) => (
          <Link
            key={a.id}
            aria-current={a.id === aba ? "page" : undefined}
            href={`/projetos/${id}?aba=${a.id}`}
            className={`plan-pill${a.id === aba ? " active" : ""}`}
          >
            {a.label}
          </Link>
        ))}
      </nav>

      {aba === "etapas" && (
        <>
          {etapas.length === 0 ? (
            <div className="empty">
              <p>Nenhuma etapa ainda. Quebre o projeto em etapas e acompanhe o andamento de cada uma.</p>
            </div>
          ) : (
            etapas.map((e) => (
              <div className="card" key={e.id}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{e.nome}</div>
                    <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
                      {statusEtapa(e.pct_fisico)}
                      {e.prazo && ` · até ${fmtDataBR(e.prazo)}`}
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>{fmtBRL(e.orcado)}</div>
                    <div style={{ fontSize: 11, color: "var(--ink-3)" }}>{e.pct_fisico}% pronto</div>
                  </div>
                </div>
                <Progresso pct={e.pct_fisico} />
                <ActionForm action={atualizarEtapa.bind(null, e.id)} style={{ marginTop: 8 }}>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      name="pct"
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      inputMode="numeric"
                      required
                      aria-label="Andamento (%)"
                      defaultValue={e.pct_fisico}
                      className="form-control"
                    />
                    <button type="submit" className="row-action-btn pago">
                      Atualizar %
                    </button>
                  </div>
                </ActionForm>
                <div className="row-actions">
                  <ActionButton
                    className="row-action-btn excluir"
                    label="Excluir"
                    confirmMsg="Excluir esta etapa?"
                    action={excluirEtapa.bind(null, e.id)}
                  />
                </div>
              </div>
            ))
          )}

          <details className="card">
            <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova etapa</summary>
            <ActionForm action={criarEtapa.bind(null, id)} resetOnSuccess style={{ marginTop: 14 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="et-nome">
                  Nome
                </label>
                <input id="et-nome" name="nome" required maxLength={80} className="form-control" />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="et-orcado">
                  Orçado (R$)
                </label>
                <input
                  id="et-orcado"
                  name="orcado"
                  type="number"
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  defaultValue={0}
                  className="form-control"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="et-prazo">
                  Prazo <span>(opcional)</span>
                </label>
                <input id="et-prazo" name="prazo" type="date" className="form-control" />
              </div>
              <button type="submit" className="btn-submit">
                Salvar etapa
              </button>
            </ActionForm>
          </details>
        </>
      )}

      {aba === "fornecedores" && (
        <>
          {grupos.size === 0 ? (
            <div className="empty">
              <p>Nenhuma cotação ainda. Cadastre as propostas por item e aprove a escolhida.</p>
            </div>
          ) : (
            [...grupos.entries()].map(([chave, cotacoes]) => (
              <div className="card" key={chave}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{cotacoes[0].item}</div>
                {cotacoes.map((f) => (
                  <div
                    key={f.id}
                    style={{ padding: "8px 0", borderTop: "1px solid rgba(110,98,94,0.12)" }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{f.fornecedor}</div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: COR_COTACAO[f.status] }}>
                          {f.status}
                        </div>
                      </div>
                      <div style={{ fontWeight: 800, fontSize: 15, flexShrink: 0 }}>{fmtBRL(f.valor)}</div>
                    </div>
                    <div className="row-actions" style={{ marginTop: 8, paddingTop: 8 }}>
                      {f.status !== "Aprovada" && (
                        <ActionButton
                          className="row-action-btn pago"
                          label="Aprovar"
                          confirmMsg={`Aprovar ${f.fornecedor}? As outras cotações deste item serão recusadas.`}
                          action={aprovarFornecedor.bind(null, f.id)}
                        />
                      )}
                      <ActionButton
                        className="row-action-btn excluir"
                        label="Excluir"
                        confirmMsg="Excluir esta cotação?"
                        action={excluirFornecedor.bind(null, f.id)}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ))
          )}

          <details className="card">
            <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova cotação</summary>
            <ActionForm action={criarFornecedor.bind(null, id)} resetOnSuccess style={{ marginTop: 14 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="fo-item">
                  Item cotado <span>(cotações do mesmo item competem)</span>
                </label>
                <input
                  id="fo-item"
                  name="item"
                  required
                  maxLength={80}
                  placeholder="Ex: Mármore da cozinha"
                  className="form-control"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="fo-fornecedor">
                  Fornecedor
                </label>
                <input id="fo-fornecedor" name="fornecedor" required maxLength={80} className="form-control" />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="fo-valor">
                  Valor (R$)
                </label>
                <input
                  id="fo-valor"
                  name="valor"
                  type="number"
                  min={0.01}
                  step="0.01"
                  inputMode="decimal"
                  required
                  className="form-control"
                />
              </div>
              <button type="submit" className="btn-submit">
                Salvar cotação
              </button>
            </ActionForm>
          </details>
        </>
      )}

      {aba === "lancamentos" && (
        <div className="card">
          {linhas.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--grey)", margin: 0 }}>
              Nenhum lançamento ligado. Ao criar um lançamento, escolha este projeto no campo
              &quot;Projeto&quot; (o responsável precisa ser o mesmo do projeto).
            </p>
          ) : (
            linhas.map((l) => (
              <Link
                key={l.id}
                href={`/lancamentos/${l.id}/editar`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "8px 0",
                  borderBottom: "1px solid rgba(110,98,94,0.12)",
                  fontSize: 13,
                  color: "inherit",
                  textDecoration: "none",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{l.descricao}</div>
                  <div style={{ fontSize: 11, color: "var(--grey)" }}>{fmtDataBR(l.data)}</div>
                </div>
                <div
                  style={{
                    fontWeight: 700,
                    color: l.tipo === "Receita" ? "var(--casal)" : "var(--red)",
                    flexShrink: 0,
                  }}
                >
                  {l.tipo === "Receita" ? "+" : "-"}
                  {fmtBRL(l.valor)}
                </div>
              </Link>
            ))
          )}
        </div>
      )}
    </>
  );
}
