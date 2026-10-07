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
  searchParams: Promise<{ mes?: string; ano?: string; q?: string; categoria?: string; resp?: string }>;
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

  const todos = unwrap(resLancamentos);

  // Filtra em memória: o mês já veio inteiro do banco, então não há consulta nova nem texto do
  // usuário indo para o PostgREST. Categoria e responsável só valem se existirem na família
  // (um valor inventado na URL é ignorado em vez de esvaziar a lista).
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const q = (sp.q ?? "").trim().slice(0, 80);
  const categoriaFiltro = categoriaPorId.has(sp.categoria ?? "") ? (sp.categoria ?? "") : "";
  const respFiltro =
    sp.resp === "casal" || ctx.members.some((m) => m.id === sp.resp) ? (sp.resp ?? "") : "";
  const qNorm = norm(q);
  const lista = todos.filter(
    (l) =>
      (!qNorm || norm(`${l.descricao} ${l.fornecedor ?? ""}`).includes(qNorm)) &&
      (!categoriaFiltro || l.categoria_id === categoriaFiltro) &&
      (!respFiltro ||
        (respFiltro === "casal" ? l.resp_type === "casal" : l.resp_member_id === respFiltro)),
  );
  const nFiltros = [q, categoriaFiltro, respFiltro].filter(Boolean).length;
  const limparHref = `/lancamentos?mes=${mes}&ano=${ano}`;

  // Só categorias com lançamento no mês (mais a escolhida), senão o select vira a lista toda.
  const idsCategoria = new Set(todos.map((l) => l.categoria_id));
  if (categoriaFiltro) idsCategoria.add(categoriaFiltro);
  const opcoesCategoria = [...idsCategoria]
    .map((id) => categoriaPorId.get(id))
    .filter((c): c is Categoria => !!c)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  return (
    <>
      <MonthSelector mes={mes} ano={ano} />

      {/* key: remonta ao mudar o filtro, pra os campos refletirem a URL (defaultValue só vale
          na montagem) e o painel voltar recolhido depois de aplicar. */}
      <details className="card" key={`${q}|${categoriaFiltro}|${respFiltro}`}>
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
          Filtros{nFiltros > 0 && ` (${nFiltros})`}
        </summary>
        <form method="get" action="/lancamentos" style={{ marginTop: 14 }}>
          <input type="hidden" name="mes" value={mes} />
          <input type="hidden" name="ano" value={ano} />
          <div className="form-group">
            <label className="form-label" htmlFor="filtro-q">
              Buscar
            </label>
            <input
              id="filtro-q"
              name="q"
              type="search"
              className="form-control"
              placeholder="Descrição ou fornecedor"
              defaultValue={q}
              maxLength={80}
              autoComplete="off"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="filtro-categoria">
              Categoria
            </label>
            <select
              id="filtro-categoria"
              name="categoria"
              className="form-control"
              defaultValue={categoriaFiltro}
            >
              <option value="">Todas</option>
              {opcoesCategoria.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="filtro-resp">
              Responsável
            </label>
            <select id="filtro-resp" name="resp" className="form-control" defaultValue={respFiltro}>
              <option value="">Todos</option>
              <option value="casal">💑 Casal</option>
              {ctx.members.map((m) => (
                <option key={m.id} value={m.id}>
                  💳 {m.profiles?.display_name ?? "—"}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-submit">
            Aplicar
          </button>
          {nFiltros > 0 && (
            <Link href={limparHref} className="row-action-btn" style={{ marginTop: 10 }}>
              Limpar filtros
            </Link>
          )}
        </form>
      </details>

      {nFiltros > 0 && todos.length > 0 && (
        <div style={{ fontSize: 12, color: "var(--ink-3)", margin: "0 4px 10px" }}>
          {lista.length} de {todos.length} lançamento(s)
        </div>
      )}

      {lista.length === 0 && todos.length > 0 ? (
        <div className="empty">
          <div className="empty-icon">🔎</div>
          <p>Nenhum lançamento com esses filtros.</p>
          <Link href={limparHref} className="row-action-btn pago">
            Limpar filtros
          </Link>
        </div>
      ) : lista.length === 0 ? (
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
