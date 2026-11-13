import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRight, ArrowRight, Check, Clock, Paperclip } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { ausenteNoBanco, carregarContas, todasAsLinhas, unwrap } from "@/lib/consulta";
import { rangeDoMes, periodoAtual, mesDaUrl, anoDaUrl } from "@/lib/periodo";
import { fmtBRL, fmtDataBR, MONTH_NAMES } from "@/lib/format";
import { parcelaTexto } from "@/lib/lancamentos";
import { ActionButton } from "@/components/ActionButton";
import { AbasExtrato } from "@/components/AbasExtrato";
import { MonthSelector } from "@/components/MonthSelector";
import { PageHead } from "@/components/PageHead";
import { LancamentoActions } from "@/components/lancamentos/LancamentoActions";
import { PagarEmLote } from "@/components/lancamentos/PagarEmLote";
import { excluirTransferencia } from "./transferencia-actions";
import type { Categoria, FormaPagamento, Lancamento, Projeto, Transferencia } from "@/lib/supabase/types";

export const metadata: Metadata = { title: "Extrato" };

export default async function LancamentosPage({
  searchParams,
}: {
  searchParams: Promise<{
    mes?: string;
    ano?: string;
    q?: string;
    categoria?: string;
    resp?: string;
    situacao?: string;
  }>;
}) {
  const ctx = await exigirHousehold();

  const sp = await searchParams;
  const atual = periodoAtual();
  const mes = mesDaUrl(sp.mes, atual.mes);
  const ano = anoDaUrl(sp.ano, atual.ano);
  const { inicio, fimExclusivo } = rangeDoMes(mes, ano);

  const supabase = await createClient();
  const [todos, resCategorias, resFormasPagamento, resProjetos, resTransferencias, resContas] =
    await Promise.all([
      todasAsLinhas<Lancamento>((de, ate) =>
        supabase
          .from("lancamentos")
          .select("*")
          .eq("household_id", ctx.householdId)
          .gte("data", inicio)
          .lt("data", fimExclusivo)
          .order("data", { ascending: false })
          .order("id")
          .range(de, ate)
          .returns<Lancamento[]>(),
      ),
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
      supabase
        .from("projetos")
        .select("id, nome")
        .eq("household_id", ctx.householdId)
        .returns<Pick<Projeto, "id" | "nome">[]>(),
      supabase
        .from("transferencias")
        .select("*")
        .eq("household_id", ctx.householdId)
        .gte("data", inicio)
        .lt("data", fimExclusivo)
        .order("data", { ascending: false })
        .returns<Transferencia[]>(),
      carregarContas(supabase, ctx.householdId),
    ]);

  const transferencias = ausenteNoBanco(resTransferencias.error) ? [] : unwrap(resTransferencias);
  const contaPorId = new Map(resContas.contas.map((c) => [c.id, c.nome]));
  const contasAtivas = resContas.contas.filter((c) => !c.arquivada).length;
  const projetoPorId = new Map(unwrap(resProjetos).map((p) => [p.id, p.nome]));
  const categoriaPorId = new Map(unwrap(resCategorias).map((c) => [c.id, c]));
  const formaPorId = new Map(unwrap(resFormasPagamento).map((f) => [f.id, f]));
  const membroPorId = new Map(ctx.members.map((m) => [m.id, m]));

  function nomeResponsavel(l: Lancamento): string {
    if (l.resp_type === "casal") return ctx.householdName;
    const membro = l.resp_member_id ? membroPorId.get(l.resp_member_id) : null;
    return membro?.profiles?.display_name ?? "—";
  }

  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const q = (sp.q ?? "").trim().slice(0, 80);
  const categoriaFiltro = categoriaPorId.has(sp.categoria ?? "") ? (sp.categoria ?? "") : "";
  const respFiltro =
    sp.resp === "casal" || ctx.members.some((m) => m.id === sp.resp) ? (sp.resp ?? "") : "";
  const situacaoFiltro = sp.situacao === "A Pagar" || sp.situacao === "Pago" ? sp.situacao : "";
  const qNorm = norm(q);
  const lista = todos.filter(
    (l) =>
      (!qNorm || norm(`${l.descricao} ${l.fornecedor ?? ""}`).includes(qNorm)) &&
      (!categoriaFiltro || l.categoria_id === categoriaFiltro) &&
      (!situacaoFiltro || l.status_pagamento === situacaoFiltro) &&
      (!respFiltro ||
        (respFiltro === "casal" ? l.resp_type === "casal" : l.resp_member_id === respFiltro)),
  );
  const nFiltros = [q, categoriaFiltro, respFiltro, situacaoFiltro].filter(Boolean).length;
  const emAberto = lista.filter((l) => l.status_pagamento === "A Pagar");
  const emAbertoTotal = emAberto.reduce((s, l) => s + l.valor, 0);
  const limparHref = `/lancamentos?mes=${mes}&ano=${ano}`;

  const idsCategoria = new Set(todos.map((l) => l.categoria_id));
  if (categoriaFiltro) idsCategoria.add(categoriaFiltro);
  const opcoesCategoria = [...idsCategoria]
    .map((id) => categoriaPorId.get(id))
    .filter((c): c is Categoria => !!c)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  const mostrarUltimos = mes === atual.mes && ano === atual.ano && nFiltros === 0 && todos.length < 3;
  const ultimos = mostrarUltimos
    ? unwrap(
        await supabase
          .from("lancamentos")
          .select("*")
          .eq("household_id", ctx.householdId)
          .lt("data", inicio)
          .order("data", { ascending: false })
          .order("id")
          .limit(5)
          .returns<Lancamento[]>(),
      )
    : [];
  const [anoVer, mesVer] = (ultimos[0]?.data ?? "").split("-").map(Number);

  function linha(l: Lancamento) {
    const categoria = categoriaPorId.get(l.categoria_id);
    const forma = formaPorId.get(l.forma_pagamento_id);
    const parcela = parcelaTexto(l.parcela_num, l.parcela_total);
    const projeto = l.projeto_id ? projetoPorId.get(l.projeto_id) : undefined;
    const pago = l.status_pagamento === "Pago";
    return (
      <div className="lanc-row" key={l.id}>
        <div className="list-main">
          <div className="list-title">
            {l.descricao}
            {parcela && <span className="parcela"> {parcela}</span>}
            {l.anexo_path && <Paperclip size={14} className="icone-anexo" aria-label="Tem comprovante" />}
          </div>
          <div className="list-meta">
            {[categoria?.nome ?? "Sem categoria", fmtDataBR(l.data), projeto].filter(Boolean).join(" · ")}
          </div>
          <div className="list-meta">
            {[nomeResponsavel(l), forma?.nome].filter(Boolean).join(" · ")}
          </div>
        </div>
        <div className="lanc-side">
          <div className={`list-amount${l.tipo === "Receita" ? " receita" : ""}`}>
            {l.tipo === "Receita" ? "+" : "-"}
            {fmtBRL(l.valor)}
          </div>
          <div className={`status ${pago ? "pago" : "pendente"}`}>
            {pago ? <Check size={14} aria-hidden /> : <Clock size={14} aria-hidden />}
            {pago ? "Pago" : "A pagar"}
          </div>
        </div>
        <LancamentoActions
          id={l.id}
          statusPagamento={l.status_pagamento}
          householdId={ctx.householdId}
          temAnexo={!!l.anexo_path}
          descricao={`${l.descricao}${parcela ? ` ${parcela}` : ""}`}
          valor={fmtBRL(l.valor)}
          data={fmtDataBR(l.data)}
        />
      </div>
    );
  }

  return (
    <>
      <PageHead titulo="Extrato">
        <MonthSelector mes={mes} ano={ano} />
      </PageHead>
      <AbasExtrato atual="lancamentos" mes={mes} ano={ano} />

      {ctx.members.length > 1 && (
        <div className="chips" role="navigation" aria-label="Visão rápida do extrato" style={{ marginBottom: 12 }}>
          <Link
            href={`/lancamentos?mes=${mes}&ano=${ano}`}
            className="chip"
            aria-current={respFiltro === "" ? "page" : undefined}
            style={
              respFiltro === ""
                ? { background: "var(--teal-dk)", color: "#fff", borderColor: "var(--teal-dk)", fontWeight: 700 }
                : undefined
            }
          >
            Tudo
          </Link>
          <Link
            href={`/lancamentos?mes=${mes}&ano=${ano}&resp=casal`}
            className="chip"
            aria-current={respFiltro === "casal" ? "page" : undefined}
            style={
              respFiltro === "casal"
                ? { background: "var(--teal-dk)", color: "#fff", borderColor: "var(--teal-dk)", fontWeight: 700 }
                : undefined
            }
          >
            Só Rateio ({ctx.householdName})
          </Link>
          <Link
            href={`/lancamentos?mes=${mes}&ano=${ano}&resp=${ctx.memberId}`}
            className="chip"
            aria-current={respFiltro === ctx.memberId ? "page" : undefined}
            style={
              respFiltro === ctx.memberId
                ? { background: "var(--teal-dk)", color: "#fff", borderColor: "var(--teal-dk)", fontWeight: 700 }
                : undefined
            }
          >
            Só Meu (Privado)
          </Link>
        </div>
      )}

      <details className="card" key={`${q}|${categoriaFiltro}|${respFiltro}|${situacaoFiltro}`}>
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
          {opcoesCategoria.length > 0 && (
            <div className="form-group">
              <span className="form-label">Categoria</span>
              {opcoesCategoria.length < 6 ? (
                <div className="chips" role="group" aria-label="Categoria">
                  {[
                    { id: "", rotulo: "Todas" },
                    ...opcoesCategoria.map((c) => ({ id: c.id, rotulo: c.nome })),
                  ].map((op) => (
                    <label key={op.id} className="chip" style={{ cursor: "pointer" }}>
                      <input
                        type="radio"
                        name="categoria"
                        value={op.id}
                        defaultChecked={categoriaFiltro === op.id}
                        style={{ marginRight: 6 }}
                      />
                      {op.rotulo}
                    </label>
                  ))}
                </div>
              ) : (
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
              )}
            </div>
          )}
          <div className="form-group">
            <span className="form-label">Situação</span>
            <div className="chips" role="group" aria-label="Situação">
              {[
                { id: "", rotulo: "Todas" },
                { id: "A Pagar", rotulo: "A pagar" },
                { id: "Pago", rotulo: "Pago" },
              ].map((op) => (
                <label key={op.id} className="chip" style={{ cursor: "pointer" }}>
                  <input
                    type="radio"
                    name="situacao"
                    value={op.id}
                    defaultChecked={situacaoFiltro === op.id}
                    style={{ marginRight: 6 }}
                  />
                  {op.rotulo}
                </label>
              ))}
            </div>
          </div>
          <div className="form-group">
            <span className="form-label">Responsável</span>
            <div className="chips" role="group" aria-label="Responsável">
              {[
                { id: "", rotulo: "Todos" },
                { id: "casal", rotulo: ctx.householdName },
                ...ctx.members.map((m) => ({
                  id: m.id,
                  rotulo: m.profiles?.display_name ?? "—",
                })),
              ].map((op) => (
                <label key={op.id} className="chip" style={{ cursor: "pointer" }}>
                  <input
                    type="radio"
                    name="resp"
                    value={op.id}
                    defaultChecked={respFiltro === op.id}
                    style={{ marginRight: 6 }}
                  />
                  {op.rotulo}
                </label>
              ))}
            </div>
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

      {emAberto.length > 1 && (
        <div className="card barra-lote">
          <span>
            <strong>{emAberto.length} em aberto</strong> nesta lista · {fmtBRL(emAbertoTotal)}
          </span>
          <PagarEmLote
            ids={emAberto.map((l) => l.id)}
            total={emAbertoTotal}
            rotulo="Marcar todas como pagas"
          />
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
        <div className="card lista">{lista.map(linha)}</div>
      )}

      {ultimos.length > 0 && (
        <div className="card lista">
          <div className="card-title">
            <Clock size={18} aria-hidden />
            Últimos lançamentos
          </div>
          {ultimos.map(linha)}
          <Link href={`/lancamentos?mes=${mesVer}&ano=${anoVer}`} className="card-link">
            Ver {MONTH_NAMES[mesVer - 1].toLowerCase()}
            {anoVer !== ano && ` de ${anoVer}`} <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}

      {resContas.disponivel && (transferencias.length > 0 || contasAtivas > 1) && (
        <div className="card">
          <div className="card-title">
            <ArrowLeftRight size={18} aria-hidden />
            Transferências do mês
          </div>
          {transferencias.map((t) => (
            <div key={t.id} className="list-row">
              <div className="list-main">
                <div className="list-title">{t.descricao}</div>
                <div className="list-meta">
                  {fmtDataBR(t.data)} · {contaPorId.get(t.conta_origem) ?? "—"} → {contaPorId.get(t.conta_destino) ?? "—"}
                </div>
              </div>
              <span className="list-amount">{fmtBRL(t.valor)}</span>
              <ActionButton
                label="Excluir"
                className="row-action-btn excluir"
                confirmMsg={`Excluir a transferência de ${fmtBRL(t.valor)}?`}
                action={excluirTransferencia.bind(null, t.id)}
              />
            </div>
          ))}
          {contasAtivas > 1 && (
            <Link href="/lancamentos/transferir" className="card-link">
              Transferir entre contas <ArrowRight size={16} aria-hidden />
            </Link>
          )}
        </div>
      )}
    </>
  );
}
