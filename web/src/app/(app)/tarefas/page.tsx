import type { Metadata } from "next";
import { PageHead } from "@/components/PageHead";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold, type HouseholdContext } from "@/lib/household";
import { unwrap } from "@/lib/consulta";
import { fmtDataBR, fmtDataTs } from "@/lib/format";
import { hojeSP } from "@/lib/periodo";
import { prazoSugerido } from "@/lib/projetos";
import {
  porPrazoEPrioridade,
  STATUS_ABERTOS,
  type EtapaOpcao,
  type ProjetoOpcao,
} from "@/lib/tarefas";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { Progresso } from "@/components/projetos/Progresso";
import { TarefaCampos } from "@/components/tarefas/TarefaCampos";
import type { PrioridadeTarefa, Tarefa } from "@/lib/supabase/types";
import { criarTarefa, editarTarefa, excluirTarefa, mudarStatus } from "./actions";

const COR_PRIORIDADE: Record<PrioridadeTarefa, string> = {
  Alta: "var(--amber)",
  Média: "var(--ink-2)",
  Baixa: "var(--ink-3)",
};

interface CartaoProps {
  t: Tarefa;
  ctx: HouseholdContext;
  hoje: string;
  projetos: ProjetoOpcao[];
  etapas: EtapaOpcao[];
}

function Cartao({ t, ctx, hoje, projetos, etapas }: CartaoProps) {
  const concluida = t.status === "Concluída";
  const atrasada = !concluida && !!t.prazo && t.prazo < hoje;
  const projeto = projetos.find((p) => p.id === t.projeto_id);
  const etapa = etapas.find((e) => e.id === t.etapa_id);
  const atribuido = ctx.members.find((m) => m.id === t.atribuido_a)?.profiles?.display_name;

  return (
    <div className="card" style={{ opacity: concluida ? 0.6 : 1 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14, overflowWrap: "anywhere" }}>{t.titulo}</div>
          {t.descricao && (
            <div
              style={{
                fontSize: 12,
                color: "var(--ink-3)",
                marginTop: 2,
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere",
              }}
            >
              {t.descricao}
            </div>
          )}
        </div>
        <div
          style={{
            flexShrink: 0,
            fontSize: 12,
            fontWeight: 700,
            color: COR_PRIORIDADE[t.prioridade],
          }}
        >
          ● {t.prioridade}
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "2px 10px",
          fontSize: 12,
          color: "var(--ink-3)",
          marginTop: 6,
        }}
      >
        {t.prazo && (
          <span style={atrasada ? { color: "var(--red)", fontWeight: 600 } : undefined}>
            {atrasada ? "Atrasada · " : ""}
            {t.prazo === hoje ? "Hoje" : fmtDataBR(t.prazo)}
            {/* gerada por um modelo, sem fonte para esse prazo (o modelo sai da chave: sem consulta a mais) */}
            {prazoSugerido(t.modelo_chave) && " (prazo sugerido)"}
          </span>
        )}
        {projeto && (
          <span>
            {projeto.icone} {projeto.nome}
            {etapa && ` › ${etapa.nome}`}
          </span>
        )}
        <span>
          {t.resp_type === "casal" ? `${ctx.householdName}${atribuido ? ` · ${atribuido}` : ""}` : "Só eu"}
        </span>
        {t.aguardando_de && <span>Aguardando: {t.aguardando_de}</span>}
        {t.concluida_em && <span>Concluída em {fmtDataTs(t.concluida_em)}</span>}
      </div>
      <div className="row-actions">
        {t.status === "Pendente" && (
          <ActionButton label="Iniciar" action={mudarStatus.bind(null, t.id, "Em andamento")} />
        )}
        {t.status === "Aguardando" && (
          <ActionButton label="Retomar" action={mudarStatus.bind(null, t.id, "Em andamento")} />
        )}
        {concluida ? (
          <ActionButton label="Reabrir" action={mudarStatus.bind(null, t.id, "Pendente")} />
        ) : (
          <ActionButton
            className="row-action-btn pago"
            label="Concluir"
            action={mudarStatus.bind(null, t.id, "Concluída")}
          />
        )}
        <ActionButton
          className="row-action-btn excluir"
          label="Excluir"
          confirmMsg="Excluir esta tarefa?"
          action={excluirTarefa.bind(null, t.id)}
        />
      </div>
      {!concluida && (
        <details style={{ marginTop: 12 }}>
          <summary style={{ fontWeight: 600, fontSize: 12, cursor: "pointer", color: "var(--ink-2)" }}>
            Editar
          </summary>
          <ActionForm action={editarTarefa.bind(null, t.id)} style={{ marginTop: 12 }}>
            <TarefaCampos
              idPrefix={`tarefa-${t.id}`}
              tarefa={t}
              members={ctx.members}
              familia={ctx.householdName}
              projetos={projetos}
              etapas={etapas}
            />
            <button type="submit" className="btn-submit">
              Salvar alterações
            </button>
          </ActionForm>
        </details>
      )}
    </div>
  );
}

export const metadata: Metadata = { title: "Tarefas" };

export default async function TarefasPage() {
  const ctx = await exigirHousehold();

  // Sem filtro de privacidade aqui: o RLS já esconde as individuais do parceiro.
  const supabase = await createClient();
  const [resAbertas, resConcluidas, resProjetos, resEtapas] = await Promise.all([
    supabase
      .from("tarefas")
      .select("*")
      .eq("household_id", ctx.householdId)
      .neq("status", "Concluída")
      .order("created_at")
      .returns<Tarefa[]>(),
    supabase
      .from("tarefas")
      .select("*", { count: "exact" })
      .eq("household_id", ctx.householdId)
      .eq("status", "Concluída")
      .order("concluida_em", { ascending: false })
      .limit(20)
      .returns<Tarefa[]>(),
    supabase
      .from("projetos")
      .select("id, nome, icone, status")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<ProjetoOpcao[]>(),
    supabase
      .from("projeto_etapas")
      .select("id, projeto_id, nome")
      .eq("household_id", ctx.householdId)
      .order("created_at")
      .returns<EtapaOpcao[]>(),
  ]);

  const hoje = hojeSP();
  const listaProjetos = unwrap(resProjetos);
  const listaEtapas = unwrap(resEtapas);
  const listaAbertas = unwrap(resAbertas);
  const listaConcluidas = unwrap(resConcluidas);
  const totalConcluidas = resConcluidas.count ?? listaConcluidas.length;
  const totalTarefas = listaAbertas.length + totalConcluidas;

  return (
    <>
      <PageHead titulo="Tarefas" />

      {totalTarefas > 0 && (
        <div className="card">
          <div className="bar-head" style={{ marginBottom: 6 }}>
            <span className="bar-head-nome">Progresso das tarefas</span>
            <span className="bar-head-valor">
              {totalConcluidas} de {totalTarefas} {totalTarefas === 1 ? "feita" : "feitas"}
              <span> · {Math.round((totalConcluidas / totalTarefas) * 100)}%</span>
            </span>
          </div>
          <Progresso pct={(totalConcluidas / totalTarefas) * 100} />
        </div>
      )}

      <details className="card" open={totalTarefas === 0}>
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova tarefa</summary>
        <ActionForm action={criarTarefa} resetOnSuccess style={{ marginTop: 14 }}>
          <TarefaCampos
            idPrefix="nova-tarefa"
            members={ctx.members}
            familia={ctx.householdName}
            projetos={listaProjetos}
            etapas={listaEtapas}
          />
          <button type="submit" className="btn-submit">
            Salvar tarefa
          </button>
        </ActionForm>
      </details>

      {listaAbertas.length === 0 && (
        <div className="empty">
          <div className="empty-icon">✅</div>
          <p>Nenhuma tarefa em aberto.</p>
        </div>
      )}

      {STATUS_ABERTOS.map((status) => {
        const itens = listaAbertas.filter((t) => t.status === status).sort(porPrazoEPrioridade);
        if (itens.length === 0) return null;
        // Sem prazo (o modelo não inventa data para o que já passou): grupo próprio no fim, sem selo e sem contar como
        // atrasada. A ordenação já põe as sem prazo por último.
        const semData = itens.filter((t) => !t.prazo);
        const cartao = (t: Tarefa) => (
          <Cartao key={t.id} t={t} ctx={ctx} hoje={hoje} projetos={listaProjetos} etapas={listaEtapas} />
        );
        return (
          <section key={status}>
            <h2
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: "var(--ink-3)",
                textTransform: "uppercase",
                letterSpacing: 0.7,
                margin: "4px 4px 8px",
              }}
            >
              {status} ({itens.length})
            </h2>
            {itens.filter((t) => t.prazo).map(cartao)}
            {semData.length > 0 && (
              <>
                <h3 style={{ fontSize: 12, fontWeight: 600, color: "var(--ink-3)", margin: "4px 4px 8px" }}>
                  Sem data ({semData.length})
                </h3>
                {semData.map(cartao)}
              </>
            )}
          </section>
        );
      })}

      {listaConcluidas.length > 0 && (
        <details>
          <summary
            style={{ fontWeight: 700, fontSize: 14, cursor: "pointer", margin: "4px 4px 8px" }}
          >
            Concluídas recentes ({listaConcluidas.length})
          </summary>
          {listaConcluidas.map((t) => (
            <Cartao
              key={t.id}
              t={t}
              ctx={ctx}
              hoje={hoje}
              projetos={listaProjetos}
              etapas={listaEtapas}
            />
          ))}
        </details>
      )}
    </>
  );
}
