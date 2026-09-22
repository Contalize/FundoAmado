import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { unwrap } from "@/lib/consulta";
import { rangeDoMes, periodoAtual } from "@/lib/periodo";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { MonthSelector } from "@/components/MonthSelector";
import { LancamentoActions } from "@/components/lancamentos/LancamentoActions";
import type { Categoria, FormaPagamento, Lancamento } from "@/lib/supabase/types";

export default async function LancamentosPage({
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
  const [resLancamentos, resCategorias, resFormasPagamento] = await Promise.all([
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
      supabase
        .from("formas_pagamento")
        .select("id, household_id, nome")
        .eq("household_id", ctx.householdId)
        .returns<FormaPagamento[]>(),
    ]);

  const categoriaPorId = new Map(unwrap(resCategorias).map((c) => [c.id, c]));
  const formaPorId = new Map(unwrap(resFormasPagamento).map((f) => [f.id, f]));
  const membroPorId = new Map(ctx.members.map((m) => [m.id, m]));

  function nomeResponsavel(l: Lancamento): string {
    if (l.resp_type === "casal") return "💑 Casal";
    const membro = l.resp_member_id ? membroPorId.get(l.resp_member_id) : null;
    return `💳 ${membro?.profiles?.display_name ?? "—"}`;
  }

  const lista = unwrap(resLancamentos);

  return (
    <>
      <MonthSelector mes={mes} ano={ano} />

      {lista.length === 0 ? (
        <div className="empty">
          <div className="empty-icon">💸</div>
          <p>Nenhum lançamento neste mês ainda.</p>
          <Link href="/lancamentos/novo" className="row-action-btn pago">
            + Novo lançamento
          </Link>
        </div>
      ) : (
        lista.map((l) => {
          const categoria = categoriaPorId.get(l.categoria_id);
          const forma = formaPorId.get(l.forma_pagamento_id);
          return (
            <div className="card" key={l.id}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {l.descricao}
                    {l.parcela_total ? ` (${l.parcela_num}/${l.parcela_total})` : ""}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--grey)", marginTop: 2 }}>
                    {categoria?.nome ?? "Sem categoria"} · {fmtDataBR(l.data)}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--grey)", marginTop: 2 }}>
                    {nomeResponsavel(l)} · {forma?.nome ?? ""}
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div
                    style={{
                      fontWeight: 800,
                      fontSize: 15,
                      color: l.tipo === "Receita" ? "var(--casal)" : "var(--red)",
                    }}
                  >
                    {l.tipo === "Receita" ? "+" : "-"}
                    {fmtBRL(l.valor)}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: l.status_pagamento === "Pago" ? "var(--casal)" : "var(--amber)",
                      marginTop: 2,
                    }}
                  >
                    {l.status_pagamento === "Pago" ? "✅ Pago" : "🟡 A Pagar"}
                  </div>
                </div>
              </div>
              <LancamentoActions id={l.id} statusPagamento={l.status_pagamento} />
            </div>
          );
        })
      )}
    </>
  );
}
