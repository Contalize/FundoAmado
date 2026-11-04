import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold, type HouseholdContext } from "@/lib/household";
import { todasAsLinhas, unwrap } from "@/lib/consulta";
import { periodoAtual, rangeDoMes, mesDaUrl, anoDaUrl } from "@/lib/periodo";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { MonthSelector } from "@/components/MonthSelector";
import { PageHead } from "@/components/PageHead";
import {
  detectarFixosSugeridos,
  fixoEhDoUsuario,
  fixosJaCobertos,
  pedeConferencia,
  type LancamentoParaDetectarFixo,
} from "@/lib/fixos";
import { somarMeses } from "@/lib/projecao";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { RespFields } from "@/components/planejamento/RespFields";
import { EditarRecorrente } from "@/components/planejamento/EditarRecorrente";
import { EditarProvisao } from "@/components/planejamento/EditarProvisao";
import { AbaMetas } from "@/components/planejamento/AbaMetas";
import type {
  Categoria,
  FormaPagamento,
  Lancamento,
  Orcamento,
  Provisao,
  Recorrente,
} from "@/lib/supabase/types";
import {
  alternarRecorrente,
  criarProvisao,
  criarRecorrente,
  excluirProvisao,
  excluirRecorrente,
  lancarRecorrente,
  lancarTodosRecorrentes,
  marcarProvisaoPaga,
  salvarOrcamento,
} from "./actions";

type Aba = "fixos" | "orcamento" | "provisoes" | "metas";
const ABAS: { id: Aba; label: string }[] = [
  { id: "fixos", label: "Fixos" },
  { id: "orcamento", label: "Orçamento" },
  { id: "provisoes", label: "Provisões" },
  { id: "metas", label: "Metas" },
];

interface Periodo {
  mes: number;
  ano: number;
}

function nomeResponsavel(
  r: { resp_type: string; resp_member_id: string | null },
  ctx: HouseholdContext,
): string {
  // Sem o par de %: a divisão vale pelo percentual combinado da página Divisão, não pelo split_pct.
  if (r.resp_type === "casal") {
    return ctx.householdName;
  }
  return ctx.members.find((m) => m.id === r.resp_member_id)?.profiles?.display_name ?? "—";
}

async function categoriasDoHousehold(householdId: string) {
  const supabase = await createClient();
  return unwrap(
    await supabase
      .from("categorias")
      .select("id, household_id, nome, nivel1, nivel2")
      .eq("household_id", householdId)
      .order("nivel1")
      .order("nome")
      .returns<Categoria[]>(),
  );
}

// ── Aba: Orçamento ──────────────────────────────────────────────
async function AbaOrcamento({ ctx, mes, ano }: { ctx: HouseholdContext } & Periodo) {
  const supabase = await createClient();
  const { inicio, fimExclusivo } = rangeDoMes(mes, ano);
  const [categorias, resOrcamentos, despesasDoMes] = await Promise.all([
    categoriasDoHousehold(ctx.householdId),
    supabase
      .from("orcamentos")
      .select("id, household_id, categoria_id, valor")
      .eq("household_id", ctx.householdId)
      .returns<Orcamento[]>(),
    // Em páginas: o realizado por categoria não pode somar só as primeiras ~1000 linhas do mês.
    todasAsLinhas<Pick<Lancamento, "categoria_id" | "valor">>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("categoria_id, valor")
        .eq("household_id", ctx.householdId)
        .eq("tipo", "Despesa")
        .gte("data", inicio)
        .lt("data", fimExclusivo)
        .order("id")
        .range(de, ate)
        .returns<Pick<Lancamento, "categoria_id" | "valor">[]>(),
    ),
  ]);

  const orcado = new Map(unwrap(resOrcamentos).map((o) => [o.categoria_id, o.valor]));
  const realizado = new Map<string, number>();
  for (const d of despesasDoMes) {
    realizado.set(d.categoria_id, (realizado.get(d.categoria_id) ?? 0) + d.valor);
  }

  const linhas = categorias
    .filter((c) => c.nivel1 !== "Receita")
    .map((c) => ({ ...c, orcado: orcado.get(c.id) ?? 0, realizado: realizado.get(c.id) ?? 0 }))
    .sort((a, b) => Number(b.orcado > 0 || b.realizado > 0) - Number(a.orcado > 0 || a.realizado > 0));

  const totalOrcado = linhas.reduce((s, l) => s + l.orcado, 0);
  const totalRealizado = linhas.reduce((s, l) => s + l.realizado, 0);

  return (
    <>
      <div className="kpi-grid">
        <div className="kpi">
          <div className="kpi-label">Orçado</div>
          <div className="kpi-val">{fmtBRL(totalOrcado)}</div>
        </div>
        <div className={`kpi ${totalRealizado > totalOrcado && totalOrcado > 0 ? "despesa" : ""}`}>
          <div className="kpi-label">Realizado</div>
          <div className="kpi-val">{fmtBRL(totalRealizado)}</div>
        </div>
      </div>

      <ActionForm action={salvarOrcamento} className="card">
        <p style={{ fontSize: 12, color: "var(--ink-3)", margin: "0 0 14px" }}>
          O valor orçado vale para todos os meses. Deixe em branco para não orçar a categoria.
        </p>
        {linhas.map((l) => {
          const pct = l.orcado > 0 ? Math.min(100, (l.realizado / l.orcado) * 100) : 0;
          const estourou = l.orcado > 0 && l.realizado > l.orcado;
          return (
            <div key={l.id} style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13 }}>
                <label htmlFor={`orc_${l.id}`} style={{ fontWeight: 600 }}>
                  {l.nome}
                </label>
                <span style={{ color: estourou ? "var(--red)" : "var(--ink-3)", fontWeight: 600 }}>
                  {fmtBRL(l.realizado)}
                  {l.orcado > 0 && ` de ${fmtBRL(l.orcado)}`}
                </span>
              </div>
              {l.orcado > 0 && (
                <div className="budget-bar" style={{ margin: "6px 0" }}>
                  <div
                    className="budget-fill casal"
                    style={{
                      width: `${pct.toFixed(0)}%`,
                      background: estourou ? "var(--red)" : undefined,
                    }}
                  />
                </div>
              )}
              <input
                id={`orc_${l.id}`}
                name={`orc_${l.id}`}
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                placeholder="Orçamento mensal (R$)"
                defaultValue={l.orcado ? l.orcado.toFixed(2) : ""}
                className="form-control"
                style={{ marginTop: 6 }}
              />
            </div>
          );
        })}
        <button type="submit" className="btn-submit">
          Salvar orçamento
        </button>
      </ActionForm>
    </>
  );
}

// ── Aba: Fixos (recorrentes) ────────────────────────────────────
async function AbaFixos({ ctx, mes, ano }: { ctx: HouseholdContext } & Periodo) {
  const supabase = await createClient();
  const { inicio, fimExclusivo } = rangeDoMes(mes, ano);
  const antes3 = somarMeses({ mes, ano }, -3);
  const { inicio: inicioRecente } = rangeDoMes(antes3.mes, antes3.ano);
  const [categorias, resFormas, resRecorrentes, resJaLancados, resPulados, historicoRecente] = await Promise.all([
    categoriasDoHousehold(ctx.householdId),
    supabase
      .from("formas_pagamento")
      .select("id, household_id, nome")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<FormaPagamento[]>(),
    supabase
      .from("recorrentes")
      .select("*")
      .eq("household_id", ctx.householdId)
      .order("dia_vencimento")
      .returns<Recorrente[]>(),
    // Todas as despesas do mês: o que foi lançado à mão também cobre o fixo (não duplica).
    supabase
      .from("lancamentos")
      .select("recorrente_id, descricao, categoria_id, valor")
      .eq("household_id", ctx.householdId)
      .eq("tipo", "Despesa")
      .gte("data", inicio)
      .lt("data", fimExclusivo)
      .returns<{ recorrente_id: string | null; descricao: string; categoria_id: string; valor: number }[]>(),
    // Pulados do mês (0011); antes dela a leitura falha e a aba segue como era.
    supabase
      .from("recorrentes_pulados")
      .select("recorrente_id")
      .eq("household_id", ctx.householdId)
      .eq("competencia", inicio)
      .returns<{ recorrente_id: string }[]>(),
    todasAsLinhas<LancamentoParaDetectarFixo>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("data, descricao, valor, categoria_id, forma_pagamento_id, resp_type, resp_member_id, recorrente_id")
        .eq("household_id", ctx.householdId)
        .eq("tipo", "Despesa")
        .gte("data", inicioRecente)
        .lt("data", fimExclusivo)
        .order("data", { ascending: false })
        .order("id")
        .range(de, ate)
        .returns<LancamentoParaDetectarFixo[]>(),
    ),
  ]);

  const formas = unwrap(resFormas);
  const nomeCategoria = new Map(categorias.map((c) => [c.id, c.nome]));
  const lista = unwrap(resRecorrentes);
  const feitos = fixosJaCobertos(lista, unwrap(resJaLancados));
  const pulados = new Set((resPulados.data ?? []).map((l) => l.recorrente_id));
  // "Lançar pendentes" não lança o que foi pulado (o botão de cada fixo continua valendo).
  const pendentes = lista.filter((r) => r.ativo && !feitos.has(r.id) && !pulados.has(r.id));
  const sugeridos = detectarFixosSugeridos(
    historicoRecente.filter((l) => fixoEhDoUsuario(l, ctx.memberId)),
    lista,
  );

  return (
    <>
      {sugeridos.length > 0 && (
        <div className="card">
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
            Detectados nos últimos 3 meses
          </div>
          {sugeridos.map((s) => (
            <div
              key={s.descricao}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                padding: "6px 0",
              }}
            >
              <span style={{ fontSize: 13 }}>
                {s.descricao} · {fmtBRL(s.valor)} · dia {s.diaVencimento}
              </span>
              <ActionForm action={criarRecorrente}>
                <input type="hidden" name="descricao" value={s.descricao} />
                <input type="hidden" name="valor" value={s.valor} />
                <input type="hidden" name="dia" value={s.diaVencimento} />
                <input type="hidden" name="categoriaId" value={s.categoria_id} />
                <input type="hidden" name="formaPagamentoId" value={s.forma_pagamento_id} />
                <input
                  type="hidden"
                  name="resp"
                  value={s.resp_type === "casal" ? "casal" : (s.resp_member_id ?? ctx.memberId)}
                />
                <input type="hidden" name="splitPct" value={ctx.members.length > 1 ? 50 : 100} />
                <button type="submit" className="row-action-btn pago">
                  Tornar fixo
                </button>
              </ActionForm>
            </div>
          ))}
        </div>
      )}

      {pendentes.length > 0 && (
        <div className="card">
          <ActionButton
            className="btn-submit"
            label={`Lançar ${pendentes.length} pendente(s) de ${String(mes).padStart(2, "0")}/${ano}`}
            confirmMsg={`Lançar ${pendentes.length} compromisso(s) fixo(s) neste mês?`}
            action={lancarTodosRecorrentes.bind(null, mes, ano)}
          />
        </div>
      )}

      {lista.length === 0 ? (
        <div className="empty">
          <p>Nenhum compromisso fixo ainda. Cadastre aluguel, condomínio, assinaturas...</p>
        </div>
      ) : (
        lista.map((r) => {
          const lancado = feitos.has(r.id);
          // Fixo de valor que varia (água, luz): o lançamento do mês entrou com o valor do último mês.
          const doMes = historicoRecente.find((l) => l.recorrente_id === r.id && l.data >= inicio);
          const conferir = doMes && pedeConferencia(doMes, historicoRecente) ? doMes : null;
          return (
            <div className="card" key={r.id} style={{ opacity: r.ativo ? 1 : 0.55 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{r.descricao}</div>
                  <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
                    {nomeCategoria.get(r.categoria_id)} · todo dia {r.dia_vencimento}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
                    {nomeResponsavel(r, ctx)}
                  </div>
                  {conferir && (
                    <div className="list-meta">
                      Lançado com {fmtBRL(conferir.valor)}, o valor do último mês — confira na conta
                    </div>
                  )}
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div style={{ fontWeight: 800, fontSize: 15 }}>{fmtBRL(r.valor)}</div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      marginTop: 2,
                      color: !r.ativo ? "var(--ink-3)" : lancado ? "var(--casal)" : "var(--amber)",
                    }}
                  >
                    {!r.ativo
                      ? "Inativo"
                      : lancado
                        ? "Lançado no mês"
                        : pulados.has(r.id)
                          ? "Pulado neste mês"
                          : "Pendente no mês"}
                  </div>
                </div>
              </div>
              <div className="row-actions">
                {r.ativo && !lancado && (
                  <ActionButton
                    className="row-action-btn pago"
                    label="Lançar"
                    action={lancarRecorrente.bind(null, r.id, mes, ano)}
                  />
                )}
                <ActionButton
                  label={r.ativo ? "Desativar" : "Reativar"}
                  action={alternarRecorrente.bind(null, r.id, !r.ativo)}
                />
                <ActionButton
                  className="row-action-btn excluir"
                  label="Excluir"
                  confirmMsg="Excluir este compromisso fixo? Os lançamentos já feitos são mantidos."
                  action={excluirRecorrente.bind(null, r.id)}
                />
              </div>
              <EditarRecorrente
                r={r}
                categorias={categorias}
                formas={formas}
                members={ctx.members}
              />
            </div>
          );
        })
      )}

      <details className="card">
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
          Novo compromisso fixo
        </summary>
        <ActionForm action={criarRecorrente} resetOnSuccess style={{ marginTop: 14 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="rec-descricao">
              Descrição
            </label>
            <input id="rec-descricao" name="descricao" required maxLength={80} className="form-control" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rec-valor">
              Valor (R$)
            </label>
            <input
              id="rec-valor"
              name="valor"
              type="number"
              min={0.01}
              step="0.01"
              inputMode="decimal"
              required
              className="form-control"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rec-dia">
              Dia do vencimento
            </label>
            <input
              id="rec-dia"
              name="dia"
              type="number"
              min={1}
              max={31}
              required
              className="form-control"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rec-categoria">
              Categoria
            </label>
            <select id="rec-categoria" name="categoriaId" required className="form-control" defaultValue="">
              <option value="" disabled>
                Selecione
              </option>
              {categorias
                .filter((c) => c.nivel1 !== "Receita")
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rec-forma">
              Forma de pagamento
            </label>
            <select id="rec-forma" name="formaPagamentoId" required className="form-control" defaultValue="">
              <option value="" disabled>
                Selecione
              </option>
              {formas.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </div>
          <RespFields members={ctx.members} meuMembroId={ctx.memberId} familia={ctx.householdName} />
          {/* Começa com quem cadastra; a action ignora num fixo individual (que não tem pagador). */}
          {ctx.members.length > 1 && (
            <div className="form-group">
              <label className="form-label" htmlFor="rec-pago-por">
                Quem paga <span>(fixo do casal)</span>
              </label>
              <select id="rec-pago-por" name="pago_por" className="form-control" defaultValue={ctx.memberId}>
                {ctx.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.profiles?.display_name ?? "—"}
                  </option>
                ))}
                <option value="">Não definido</option>
              </select>
            </div>
          )}
          <div className="form-group">
            <label className="form-label" htmlFor="rec-conta">
              Conta <span>(opcional)</span>
            </label>
            <input id="rec-conta" name="conta" maxLength={60} className="form-control" />
          </div>
          <button type="submit" className="btn-submit">
            Salvar compromisso
          </button>
        </ActionForm>
      </details>
    </>
  );
}

// ── Aba: Provisões ──────────────────────────────────────────────
async function AbaProvisoes({ ctx, mes, ano }: { ctx: HouseholdContext } & Periodo) {
  const supabase = await createClient();
  const { inicio, fimExclusivo } = rangeDoMes(mes, ano);
  const [categorias, resProvisoes] = await Promise.all([
    categoriasDoHousehold(ctx.householdId),
    supabase
      .from("provisoes")
      .select("*")
      .eq("household_id", ctx.householdId)
      .gte("data_prevista", inicio)
      .lt("data_prevista", fimExclusivo)
      .order("data_prevista")
      .returns<Provisao[]>(),
  ]);

  const nomeCategoria = new Map(categorias.map((c) => [c.id, c.nome]));
  const lista = unwrap(resProvisoes);
  const pendentes = lista.filter((p) => p.status === "Pendente");
  const totalPendente = pendentes.reduce((s, p) => s + p.valor, 0);

  return (
    <>
      <div className="kpi-grid">
        <div className="kpi full amber">
          <div className="kpi-label">Provisionado no mês (pendente)</div>
          <div className="kpi-val">{fmtBRL(totalPendente)}</div>
          <div className="kpi-sub">{pendentes.length} item(ns)</div>
        </div>
      </div>

      {lista.length === 0 ? (
        <div className="empty">
          <p>Nenhuma provisão neste mês. Use para gastos que você já sabe que vão vir.</p>
        </div>
      ) : (
        lista.map((p) => (
          <div className="card" key={p.id} style={{ opacity: p.status === "Pago" ? 0.6 : 1 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{p.descricao}</div>
                <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
                  {fmtDataBR(p.data_prevista)}
                  {p.categoria_id && ` · ${nomeCategoria.get(p.categoria_id)}`}
                </div>
                <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
                  {nomeResponsavel(p, ctx)}
                  {p.obs && ` · ${p.obs}`}
                </div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{fmtBRL(p.valor)}</div>
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    marginTop: 2,
                    color: p.status === "Pago" ? "var(--casal)" : "var(--amber)",
                  }}
                >
                  {p.status}
                </div>
              </div>
            </div>
            <div className="row-actions">
              {p.status === "Pendente" && (
                <ActionButton
                  className="row-action-btn pago"
                  label="Marcar paga"
                  action={marcarProvisaoPaga.bind(null, p.id)}
                />
              )}
              <ActionButton
                className="row-action-btn excluir"
                label="Excluir"
                confirmMsg="Excluir esta provisão?"
                action={excluirProvisao.bind(null, p.id)}
              />
            </div>
            <EditarProvisao p={p} categorias={categorias} />
          </div>
        ))
      )}

      <details className="card">
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova provisão</summary>
        <ActionForm action={criarProvisao} resetOnSuccess style={{ marginTop: 14 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="prov-descricao">
              Descrição
            </label>
            <input id="prov-descricao" name="descricao" required maxLength={80} className="form-control" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="prov-valor">
              Valor (R$)
            </label>
            <input
              id="prov-valor"
              name="valor"
              type="number"
              min={0.01}
              step="0.01"
              inputMode="decimal"
              required
              className="form-control"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="prov-data">
              Data prevista
            </label>
            <input id="prov-data" name="dataPrevista" type="date" required className="form-control" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="prov-categoria">
              Categoria <span>(opcional)</span>
            </label>
            <select id="prov-categoria" name="categoriaId" className="form-control" defaultValue="">
              <option value="">Sem categoria</option>
              {categorias
                .filter((c) => c.nivel1 !== "Receita")
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
            </select>
          </div>
          <RespFields members={ctx.members} meuMembroId={ctx.memberId} familia={ctx.householdName} />
          <div className="form-group">
            <label className="form-label" htmlFor="prov-obs">
              Observação <span>(opcional)</span>
            </label>
            <input id="prov-obs" name="obs" maxLength={120} className="form-control" />
          </div>
          <button type="submit" className="btn-submit">
            Salvar provisão
          </button>
        </ActionForm>
      </details>
    </>
  );
}

export const metadata: Metadata = { title: "Planejar" };

export default async function PlanejamentoPage({
  searchParams,
}: {
  searchParams: Promise<{ aba?: string; mes?: string; ano?: string }>;
}) {
  const ctx = await exigirHousehold();

  const sp = await searchParams;
  const atual = periodoAtual();
  const mes = mesDaUrl(sp.mes, atual.mes);
  const ano = anoDaUrl(sp.ano, atual.ano);
  const aba: Aba = ABAS.some((a) => a.id === sp.aba) ? (sp.aba as Aba) : "fixos";

  return (
    <>
      {/* Metas não dependem do mês: lá o seletor não faria nada. Fixos dependem (lançado, pulado ou pendente no mês
          e "Lançar pendentes"), então ele fica. Os links das abas levam o mês, que não se perde ao passar por Metas. */}
      <PageHead titulo="Planejar">{aba !== "metas" && <MonthSelector mes={mes} ano={ano} />}</PageHead>

      <nav className="plan-pill-bar" aria-label="Seções do Planejar">
        {ABAS.map((a) => (
          <Link
            key={a.id}
            aria-current={a.id === aba ? "page" : undefined}
            href={`/orcamento?aba=${a.id}&mes=${mes}&ano=${ano}`}
            className={`plan-pill${a.id === aba ? " active" : ""}`}
          >
            {a.label}
          </Link>
        ))}
      </nav>

      {aba === "fixos" && <AbaFixos ctx={ctx} mes={mes} ano={ano} />}
      {aba === "orcamento" && <AbaOrcamento ctx={ctx} mes={mes} ano={ano} />}
      {aba === "provisoes" && <AbaProvisoes ctx={ctx} mes={mes} ano={ano} />}
      {aba === "metas" && <AbaMetas ctx={ctx} />}
    </>
  );
}
