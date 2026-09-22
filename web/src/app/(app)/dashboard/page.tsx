import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { unwrap } from "@/lib/consulta";
import { rangeDoMes, periodoAtual } from "@/lib/periodo";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { MonthSelector } from "@/components/MonthSelector";
import { InviteCard } from "@/components/InviteCard";
import type { Categoria, Lancamento } from "@/lib/supabase/types";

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

  const supabase = await createClient();
  const [resLancamentos, resCategorias] = await Promise.all([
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
  ]);

  const categoriaPorId = new Map(unwrap(resCategorias).map((c) => [c.id, c]));
  const lista = unwrap(resLancamentos);

  const receitas = lista.filter((l) => l.tipo === "Receita");
  const receitaTotal = receitas.reduce((s, l) => s + l.valor, 0);
  const despesas = lista.filter((l) => l.tipo !== "Receita");
  const despesaTotal = despesas.reduce((s, l) => s + l.valor, 0);
  const saldo = receitaTotal - despesaTotal;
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

  return (
    <>
      <MonthSelector mes={mes} ano={ano} />

      <div className="kpi-grid">
        <div className="kpi full receita">
          <div className="kpi-label">Receitas do mês</div>
          <div className="kpi-val">{fmtBRL(receitaTotal)}</div>
          <div className="kpi-sub">{receitas.length} lançamento(s)</div>
        </div>
        <div className="kpi full despesa">
          <div className="kpi-label">Despesas do mês</div>
          <div className="kpi-val">{fmtBRL(despesaTotal)}</div>
          <div className="kpi-sub">{despesas.length} lançamento(s)</div>
        </div>
        <div className={`kpi full ${saldo < 0 ? "despesa" : "receita"}`}>
          <div className="kpi-label">Saldo do mês</div>
          <div className="kpi-val">{fmtBRL(saldo)}</div>
          <div className="kpi-sub">receitas − despesas</div>
        </div>
        {aPagarTotal > 0 && (
          <div className="kpi full amber">
            <div className="kpi-label">A pagar</div>
            <div className="kpi-val">{fmtBRL(aPagarTotal)}</div>
            <div className="kpi-sub">{aPagarItems.length} pendente(s)</div>
          </div>
        )}
      </div>

      {topCategorias.length > 0 && (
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

      {ctx.members.length < ctx.maxMembers && <InviteCard />}
    </>
  );
}
