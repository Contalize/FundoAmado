import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { unwrap } from "@/lib/consulta";
import { rangeDoMes, periodoAtual, hojeSP, somarDias } from "@/lib/periodo";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { estadoDoConvite } from "@/lib/convites";
import { MonthSelector } from "@/components/MonthSelector";
import { InviteCard } from "@/components/InviteCard";
import { Progresso } from "@/components/projetos/Progresso";
import { marcarComoPago } from "../lancamentos/actions";
import type { Categoria, HouseholdInvite, Lancamento, Projeto, Tarefa } from "@/lib/supabase/types";

type LancamentoVencimento = Pick<Lancamento, "id" | "data_pagamento" | "descricao" | "valor">;
type TarefaResumo = Pick<Tarefa, "id" | "titulo" | "prazo">;

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; ano?: string }>;
}) {
  const ctx = await exigirHousehold();

  const sp = await searchParams;
  const atual = periodoAtual();
  const mes = Number(sp.mes) || atual.mes;
  const ano = Number(sp.ano) || atual.ano;
  const { inicio, fimExclusivo } = rangeDoMes(mes, ano);
  const hoje = hojeSP();
  const em7Dias = somarDias(hoje, 7);

  const supabase = await createClient();
  const [
    resLancamentos,
    resCategorias,
    resVencimentos,
    resProjetosAtivos,
    resGastoProjetos,
    resTarefasSemana,
    resConvites,
  ] = await Promise.all([
    supabase
      .from("lancamentos")
      .select("*")
      .eq("household_id", ctx.householdId)
      .gte("data", inicio)
      .lt("data", fimExclusivo)
      .order("data", { ascending: false })
      .returns<Lancamento[]>(),
    supabase
      .from("categorias")
      .select("id, household_id, nome, nivel1, nivel2")
      .eq("household_id", ctx.householdId)
      .returns<Categoria[]>(),
    // Vencimentos: atrasadas (antes de hoje) + próximos 7 dias. Ancorado em hoje, não no mês
    // navegado pelo MonthSelector. O lte já deixa de fora quem não tem data_pagamento.
    supabase
      .from("lancamentos")
      .select("id, data_pagamento, descricao, valor")
      .eq("household_id", ctx.householdId)
      .eq("tipo", "Despesa")
      .eq("status_pagamento", "A Pagar")
      .lte("data_pagamento", em7Dias)
      .order("data_pagamento")
      .returns<LancamentoVencimento[]>(),
    supabase
      .from("projetos")
      .select("*")
      .eq("household_id", ctx.householdId)
      .eq("status", "Ativo")
      .order("created_at")
      .returns<Projeto[]>(),
    // Gasto do projeto = soma das despesas ligadas, sempre (não só do mês navegado) — mesmo
    // cálculo de src/app/(app)/projetos/page.tsx.
    supabase
      .from("lancamentos")
      .select("projeto_id, valor")
      .eq("household_id", ctx.householdId)
      .eq("tipo", "Despesa")
      .not("projeto_id", "is", null)
      .returns<Pick<Lancamento, "projeto_id" | "valor">[]>(),
    supabase
      .from("tarefas")
      .select("id, titulo, prazo")
      .eq("household_id", ctx.householdId)
      .neq("status", "Concluída")
      .gte("prazo", hoje)
      .lte("prazo", em7Dias)
      .order("prazo")
      .returns<TarefaResumo[]>(),
    supabase
      .from("household_invites")
      .select("expires_at, used_at")
      .eq("household_id", ctx.householdId)
      .returns<Pick<HouseholdInvite, "expires_at" | "used_at">[]>(),
  ]);

  const categoriaPorId = new Map(unwrap(resCategorias).map((c) => [c.id, c]));
  const lista = unwrap(resLancamentos);

  const receitas = lista.filter((l) => l.tipo === "Receita");
  const receitaTotal = receitas.reduce((s, l) => s + l.valor, 0);
  const despesas = lista.filter((l) => l.tipo !== "Receita");
  const despesaTotal = despesas.reduce((s, l) => s + l.valor, 0);
  const saldo = receitaTotal - despesaTotal;
  // Sem receita lançada o "saldo" é só a despesa com sinal trocado: enganoso, então some.
  const semReceitas = receitas.length === 0;
  const aPagarItems = despesas.filter((l) => l.status_pagamento === "A Pagar");
  const aPagarTotal = aPagarItems.reduce((s, l) => s + l.valor, 0);

  const porCategoria = new Map<string, number>();
  for (const l of despesas) {
    const key = categoriaPorId.get(l.categoria_id)?.nivel2 ?? "Outros";
    porCategoria.set(key, (porCategoria.get(key) ?? 0) + l.valor);
  }
  const topCategorias = [...porCategoria.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxCategoria = Math.max(...topCategorias.map(([, v]) => v), 1);

  const porResponsavel = new Map<string, number>();
  for (const l of despesas) {
    const key = l.resp_type === "casal" ? "casal" : (l.resp_member_id ?? "outro");
    porResponsavel.set(key, (porResponsavel.get(key) ?? 0) + l.valor);
  }
  const maxResponsavel = Math.max(...porResponsavel.values(), 1);

  const recentes = lista.slice(0, 5);

  const vencimentos = unwrap(resVencimentos);
  const tarefasSemana = unwrap(resTarefasSemana);

  const projetosAtivos = unwrap(resProjetosAtivos);
  const gastoPorProjeto = new Map<string, number>();
  for (const l of unwrap(resGastoProjetos)) {
    if (l.projeto_id) gastoPorProjeto.set(l.projeto_id, (gastoPorProjeto.get(l.projeto_id) ?? 0) + l.valor);
  }

  const vencimentosTotal = vencimentos.reduce((s, l) => s + l.valor, 0);
  // Um título de grupo só aparece se algum card dele aparece.
  const temAcao = vencimentos.length > 0 || tarefasSemana.length > 0;
  const temVisaoGeral =
    projetosAtivos.length > 0 || topCategorias.length > 1 || porResponsavel.size > 0;

  const temVaga = ctx.members.length < ctx.maxMembers;
  const temConvitePendente = unwrap(resConvites).some((c) => estadoDoConvite(c) === "pendente");

  // Heurística simples de primeiro uso (não é exata: um mês/semana parado também bate aqui) —
  // só evita mostrar o guia pra quem claramente já usa o app.
  const primeiroUso =
    lista.length === 0 && projetosAtivos.length === 0 && tarefasSemana.length === 0;

  return (
    <>
      <MonthSelector mes={mes} ano={ano} />

      {primeiroUso && (
        <div className="card">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 8 }}>👋 Vamos começar</div>
          <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "var(--ink-2)" }}>
            <li style={{ marginBottom: 4 }}>
              <Link href="/lancamentos/novo">Cadastre suas contas fixas</Link>
            </li>
            <li style={{ marginBottom: 4 }}>
              <Link href="/projetos">Crie um projeto</Link> (viagem, casamento, reforma...)
            </li>
            <li>Convide mais alguém — logo abaixo, se e quando quiser</li>
          </ol>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi full receita">
          <div className="kpi-label">Receitas do mês</div>
          <div className="kpi-val">{fmtBRL(receitaTotal)}</div>
          <div className="kpi-sub">{receitas.length} lançamento(s)</div>
        </div>
        <div className="kpi full despesa">
          <div className="kpi-label">{semReceitas ? "Gasto do mês" : "Despesas do mês"}</div>
          <div className="kpi-val">{fmtBRL(despesaTotal)}</div>
          <div className="kpi-sub">{despesas.length} lançamento(s)</div>
        </div>
        {!semReceitas && (
          <div className={`kpi full ${saldo < 0 ? "despesa" : "receita"}`}>
            <div className="kpi-label">Saldo do mês</div>
            <div className="kpi-val">{fmtBRL(saldo)}</div>
            <div className="kpi-sub">receitas − despesas</div>
          </div>
        )}
        {aPagarTotal > 0 && (
          <div className="kpi full amber">
            <div className="kpi-label">A pagar</div>
            <div className="kpi-val">{fmtBRL(aPagarTotal)}</div>
            <div className="kpi-sub">{aPagarItems.length} pendente(s)</div>
          </div>
        )}
      </div>

      {temAcao && <div className="section-title">⚡ Precisa de ação</div>}

      {vencimentos.length > 0 && (
        <div className="card">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              marginBottom: 10,
            }}
          >
            <span style={{ fontWeight: 700, fontSize: 14 }}>📅 Vencimentos</span>
            <span style={{ fontWeight: 800, fontSize: 14, color: "var(--red)" }}>
              {fmtBRL(vencimentosTotal)}
            </span>
          </div>
          {vencimentos.map((l) => {
            const atrasada = (l.data_pagamento ?? hoje) < hoje;
            return (
              <div
                key={l.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "8px 0",
                  borderBottom: "1px solid rgba(124,117,160,0.12)",
                  fontSize: 13,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{l.descricao}</div>
                  <div style={{ fontSize: 11, color: "var(--grey)" }}>
                    {atrasada && (
                      <span
                        style={{
                          background: "var(--red-bg)",
                          color: "var(--red)",
                          fontWeight: 700,
                          borderRadius: 6,
                          padding: "1px 6px",
                          marginRight: 6,
                        }}
                      >
                        Atrasada
                      </span>
                    )}
                    {l.data_pagamento === hoje ? "Hoje" : fmtDataBR(l.data_pagamento ?? "")}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                  <span style={{ fontWeight: 700, color: "var(--red)" }}>{fmtBRL(l.valor)}</span>
                  <form action={marcarComoPago.bind(null, l.id)}>
                    <button type="submit" className="row-action-btn pago">
                      Pago
                    </button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tarefasSemana.length > 0 && (
        <div className="card">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>
            ✅ Tarefas da semana
          </div>
          {tarefasSemana.map((t) => (
            <div
              key={t.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 10,
                padding: "8px 0",
                borderBottom: "1px solid rgba(124,117,160,0.12)",
                fontSize: 13,
              }}
            >
              <span style={{ fontWeight: 600, minWidth: 0, overflowWrap: "anywhere" }}>
                {t.titulo}
              </span>
              <span style={{ fontSize: 11, color: "var(--grey)", flexShrink: 0 }}>
                {t.prazo === hoje ? "Hoje" : fmtDataBR(t.prazo ?? "")}
              </span>
            </div>
          ))}
          <Link
            href="/tarefas"
            style={{ display: "inline-block", marginTop: 10, fontSize: 12.5, color: "var(--teal-dk)" }}
          >
            Ver todas as tarefas →
          </Link>
        </div>
      )}

      {temVisaoGeral && <div className="section-title">📊 Visão geral</div>}

      {projetosAtivos.length > 0 && (
        <div className="card">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>📁 Projetos ativos</div>
          {projetosAtivos.map((p) => {
            const gasto = gastoPorProjeto.get(p.id) ?? 0;
            return (
              <Link
                key={p.id}
                href={`/projetos/${p.id}`}
                style={{ display: "block", marginBottom: 14, color: "inherit", textDecoration: "none" }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 5 }}>
                  <span style={{ fontWeight: 600 }}>
                    {p.icone} {p.nome}
                  </span>
                  <span style={{ fontWeight: 700 }}>
                    {fmtBRL(gasto)}
                    {p.orcamento_total > 0 && (
                      <span style={{ fontWeight: 500, color: "var(--ink-3)" }}>
                        {" "}
                        / {fmtBRL(p.orcamento_total)}
                      </span>
                    )}
                  </span>
                </div>
                {p.orcamento_total > 0 && (
                  <Progresso pct={(gasto / p.orcamento_total) * 100} alerta={gasto > p.orcamento_total} />
                )}
              </Link>
            );
          })}
        </div>
      )}

      {/* Com uma só categoria a barra é sempre 100%: não informa nada. */}
      {topCategorias.length > 1 && (
        <div className="card">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12 }}>Por categoria</div>
          {topCategorias.map(([nome, valor]) => (
            <div key={nome} style={{ marginBottom: 12 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 13,
                  marginBottom: 5,
                }}
              >
                <span style={{ fontWeight: 600 }}>{nome}</span>
                <span style={{ fontWeight: 700 }}>{fmtBRL(valor)}</span>
              </div>
              <div className="budget-bar">
                <div
                  className="budget-fill casal"
                  style={{ width: `${((valor / maxCategoria) * 100).toFixed(0)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {porResponsavel.size > 0 && (
        <div className="card">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12 }}>Por responsável</div>
          {ctx.members.map((m, i) => {
            const valor = porResponsavel.get(m.id) ?? 0;
            if (!valor) return null;
            return (
              <div key={m.id} style={{ marginBottom: 12 }}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: 13,
                    marginBottom: 5,
                  }}
                >
                  <span style={{ fontWeight: 600 }}>💳 {m.profiles?.display_name}</span>
                  <span style={{ fontWeight: 700 }}>{fmtBRL(valor)}</span>
                </div>
                <div className="budget-bar">
                  <div
                    className={`budget-fill membro-${i}`}
                    style={{ width: `${((valor / maxResponsavel) * 100).toFixed(0)}%` }}
                  />
                </div>
              </div>
            );
          })}
          {(porResponsavel.get("casal") ?? 0) > 0 && (
            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 13,
                  marginBottom: 5,
                }}
              >
                <span style={{ fontWeight: 600 }}>💑 Casal</span>
                <span style={{ fontWeight: 700 }}>{fmtBRL(porResponsavel.get("casal") ?? 0)}</span>
              </div>
              <div className="budget-bar">
                <div
                  className="budget-fill casal"
                  style={{
                    width: `${(((porResponsavel.get("casal") ?? 0) / maxResponsavel) * 100).toFixed(0)}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      <div className="section-title">🕐 Atividade</div>

      <div className="card">
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>Lançamentos recentes</div>
        {recentes.length === 0 ? (
          <>
            <p style={{ fontSize: 13, color: "var(--grey)" }}>Nenhum lançamento neste mês ainda.</p>
            <Link href="/lancamentos/novo" className="row-action-btn pago">
              + Novo lançamento
            </Link>
          </>
        ) : (
          recentes.map((l) => (
            <div
              key={l.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                padding: "8px 0",
                borderBottom: "1px solid rgba(124,117,160,0.12)",
                fontSize: 13,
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
            </div>
          ))
        )}
      </div>

      {temVaga && !temConvitePendente && <InviteCard />}
    </>
  );
}
