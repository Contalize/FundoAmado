"use client";

import { useState } from "react";
import { Users, Check, Clock, X, Plus, Utensils } from "lucide-react";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import {
  adicionarGrupoConvidados,
  alternarStatusConvidado,
  excluirGrupoConvidados,
} from "@/app/(app)/projetos/convidados-actions";
import {
  custoPorConvidado,
  resumoConvidados,
  type ConvidadoGrupo,
  type StatusConvidado,
} from "@/lib/convidados";
import { fmtBRL } from "@/lib/format";

interface Props {
  projetoId: string;
  orcamentoTotal: number;
  grupos: ConvidadoGrupo[];
  membrosNomes: string[];
  disponivel: boolean;
}

const ROTULO_STATUS: Record<StatusConvidado, string> = {
  confirmado: "Confirmado",
  pendente: "Pendente",
  recusado: "Recusado",
};

const COR_STATUS: Record<StatusConvidado, string> = {
  confirmado: "var(--casal)",
  pendente: "var(--amber)",
  recusado: "var(--ink-3)",
};

export function PainelConvidadosCasamento({
  projetoId,
  orcamentoTotal,
  grupos,
  membrosNomes,
  disponivel,
}: Props) {
  const opcoesLado = ["Comum", ...membrosNomes.filter((n) => n && n !== "Comum"), "Família", "Amigos"];
  const [side, setSide] = useState<string>("Comum");
  const [statusNovo, setStatusNovo] = useState<StatusConvidado>("confirmado");
  const [adultsNovo, setAdultsNovo] = useState<number>(2);
  const [childrenNovo, setChildrenNovo] = useState<number>(0);
  const [filtroStatus, setFiltroStatus] = useState<"todos" | StatusConvidado>("todos");

  if (!disponivel) {
    return (
      <div className="card">
        <div className="card-title">
          <Users size={18} aria-hidden />
          Lista de Convidados &amp; RSVP
        </div>
        <p className="list-meta" style={{ margin: 0 }}>
          A tabela de convidados (migration 0025) ainda não foi aplicada no banco de dados.
        </p>
      </div>
    );
  }

  const resumo = resumoConvidados(grupos);
  const custoEquivalente = custoPorConvidado(orcamentoTotal, resumo.pagantesBuffetEquivalente);
  const custoConfirmado = custoPorConvidado(orcamentoTotal, resumo.pagantesConfirmadosEquivalente);

  const gruposFiltrados =
    filtroStatus === "todos" ? grupos : grupos.filter((g) => g.status === filtroStatus);

  return (
    <>
      {/* KPIs de Convidados, Equivalente Buffet e Custo por Convidado */}
      <div className="card">
        <div className="card-title">
          <Users size={18} aria-hidden />
          Convidados &amp; Orçamento por Pessoa
        </div>
        <div className="kpi-grid" style={{ marginBottom: 0 }}>
          <div className="kpi">
            <div className="kpi-label">Confirmados</div>
            <div className="kpi-val" style={{ color: "var(--casal)" }}>
              {resumo.confirmadosPessoas}
            </div>
            <div className="kpi-sub">
              {resumo.confirmadosAdultos} ad. · {resumo.confirmadosCriancas} cr.
            </div>
          </div>

          <div className={`kpi ${resumo.pendentesPessoas > 0 ? "amber" : ""}`}>
            <div className="kpi-label">Pendentes RSVP</div>
            <div className="kpi-val">{resumo.pendentesPessoas}</div>
            <div className="kpi-sub">
              {resumo.recusadosPessoas > 0
                ? `${resumo.recusadosPessoas} recusaram`
                : `de ${resumo.totalPessoas} na lista`}
            </div>
          </div>

          <div className="kpi">
            <div className="kpi-label">Pagantes Buffet</div>
            <div className="kpi-val">{resumo.pagantesBuffetEquivalente}</div>
            <div className="kpi-sub">Criança = ½ pagante</div>
          </div>

          <div className="kpi">
            <div className="kpi-label">Custo / Convidado</div>
            <div className="kpi-val">
              {custoEquivalente > 0 ? fmtBRL(custoEquivalente) : "—"}
            </div>
            <div className="kpi-sub">
              {orcamentoTotal <= 0
                ? "Defina o orçamento"
                : custoConfirmado > 0 && resumo.pendentesPessoas > 0
                  ? `Só confirmados: ${fmtBRL(custoConfirmado)}`
                  : "Sobre pagantes equiv."}
            </div>
          </div>
        </div>
      </div>

      {/* Formulário rápido em 1 toque com Chips */}
      <div className="card">
        <div className="card-title">
          <Plus size={18} aria-hidden />
          Adicionar família ou grupo
        </div>
        <ActionForm
          action={adicionarGrupoConvidados.bind(null, projetoId)}
          resetOnSuccess
          okMsg="Grupo adicionado à lista."
          onReset={() => {
            setSide("Comum");
            setStatusNovo("confirmado");
            setAdultsNovo(2);
            setChildrenNovo(0);
          }}
        >
          <input type="hidden" name="side" value={side} />
          <input type="hidden" name="status" value={statusNovo} />
          <input type="hidden" name="adults" value={adultsNovo} />
          <input type="hidden" name="children" value={childrenNovo} />

          <div className="form-group">
            <label className="form-label" htmlFor="guest-group-name">
              Nome do grupo / família
            </label>
            <input
              id="guest-group-name"
              name="group_name"
              required
              maxLength={80}
              placeholder="Ex.: Tios Carlos e Ana, Padrinhos..."
              className="form-control"
            />
          </div>

          <div className="form-group">
            <span className="form-label">Adultos e crianças</span>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 12, color: "var(--ink-2)", fontWeight: 600 }}>Adultos:</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="chip"
                    aria-pressed={adultsNovo === n}
                    onClick={() => setAdultsNovo(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 12, color: "var(--ink-2)", fontWeight: 600 }}>Crianças (½):</span>
                {[0, 1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="chip"
                    aria-pressed={childrenNovo === n}
                    onClick={() => setChildrenNovo(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="form-group">
            <span className="form-label">Lado / Origem</span>
            <div className="chips" role="group" aria-label="Lado do convite">
              {opcoesLado.map((opcao) => (
                <button
                  key={opcao}
                  type="button"
                  className="chip"
                  aria-pressed={side === opcao}
                  onClick={() => setSide(opcao)}
                >
                  {opcao}
                </button>
              ))}
            </div>
          </div>

          <div className="form-group">
            <span className="form-label">Confirmação (RSVP)</span>
            <div className="chips" role="group" aria-label="Status de confirmação">
              {(["confirmado", "pendente"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className="chip"
                  aria-pressed={statusNovo === st}
                  onClick={() => setStatusNovo(st)}
                >
                  {ROTULO_STATUS[st]}
                </button>
              ))}
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="guest-dietary">
              Restrição alimentar ou observação <span>(opcional)</span>
            </label>
            <input
              id="guest-dietary"
              name="dietary_notes"
              maxLength={120}
              placeholder="Ex.: 1 vegetariano, sem lactose, cadeirante..."
              className="form-control"
            />
          </div>

          <button type="submit" className="btn-submit">
            Adicionar convidados ({adultsNovo} ad.{childrenNovo > 0 ? ` + ${childrenNovo} cr.` : ""})
          </button>
        </ActionForm>
      </div>

      {/* Lista de grupos com filtro e 1 toque para RSVP */}
      <div className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 10,
          }}
        >
          <div style={{ fontWeight: 700, fontSize: 14 }}>
            Lista de grupos ({gruposFiltrados.length})
          </div>
          {grupos.length > 0 && (
            <div className="chips" role="group" aria-label="Filtrar por confirmação">
              {(
                [
                  { id: "todos", label: "Todos" },
                  { id: "confirmado", label: "Confirmados" },
                  { id: "pendente", label: "Pendentes" },
                  { id: "recusado", label: "Recusados" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="chip"
                  aria-pressed={filtroStatus === f.id}
                  onClick={() => setFiltroStatus(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {gruposFiltrados.length === 0 ? (
          <p className="list-meta" style={{ margin: 0 }}>
            {grupos.length === 0
              ? "Nenhum grupo de convidados cadastrado ainda. Adicione as famílias acima para calcular o custo por pessoa."
              : "Nenhum grupo neste filtro."}
          </p>
        ) : (
          gruposFiltrados.map((g) => {
            const equiv = g.adults + g.children * 0.5;
            return (
              <div
                key={g.id}
                style={{
                  padding: "10px 0",
                  borderTop: "1px solid rgba(110,98,94,0.12)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{g.group_name}</div>
                    <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
                      {g.side} · {g.adults} {g.adults === 1 ? "adulto" : "adultos"}
                      {g.children > 0 && ` e ${g.children} ${g.children === 1 ? "criança" : "crianças"}`}
                      {" · "}
                      <Utensils size={11} style={{ display: "inline", verticalAlign: "-1px" }} aria-hidden />{" "}
                      {equiv} pag.
                    </div>
                    {g.dietary_notes && (
                      <div style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 3 }}>
                        Obs.: {g.dietary_notes}
                      </div>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: COR_STATUS[g.status],
                      flexShrink: 0,
                    }}
                  >
                    {ROTULO_STATUS[g.status]}
                  </div>
                </div>

                <div className="row-actions" style={{ marginTop: 8, paddingTop: 6 }}>
                  {g.status !== "confirmado" && (
                    <ActionButton
                      className="row-action-btn pago"
                      label={
                        <>
                          <Check size={14} aria-hidden /> Confirmar
                        </>
                      }
                      ariaLabel={`Confirmar presença de ${g.group_name}`}
                      action={alternarStatusConvidado.bind(null, g.id, projetoId, "confirmado")}
                    />
                  )}
                  {g.status !== "pendente" && (
                    <ActionButton
                      className="row-action-btn"
                      label={
                        <>
                          <Clock size={14} aria-hidden /> Pendente
                        </>
                      }
                      ariaLabel={`Marcar ${g.group_name} como pendente`}
                      action={alternarStatusConvidado.bind(null, g.id, projetoId, "pendente")}
                    />
                  )}
                  {g.status !== "recusado" && (
                    <ActionButton
                      className="row-action-btn"
                      label={
                        <>
                          <X size={14} aria-hidden /> Não vai
                        </>
                      }
                      ariaLabel={`Marcar ${g.group_name} como recusado`}
                      action={alternarStatusConvidado.bind(null, g.id, projetoId, "recusado")}
                    />
                  )}
                  <ActionButton
                    className="row-action-btn excluir"
                    label="Excluir"
                    confirmMsg={`Remover "${g.group_name}" da lista de convidados?`}
                    action={excluirGrupoConvidados.bind(null, g.id, projetoId)}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
