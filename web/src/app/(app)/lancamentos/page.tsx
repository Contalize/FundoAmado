import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRight, ArrowRight, Check, Clock, Paperclip, Search, X } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { ausenteNoBanco, carregarCartoes, carregarContas, todasAsLinhas, unwrap } from "@/lib/consulta";
import { Monograma } from "@/components/Monograma";
import { rangeDoMes, periodoAtual, mesDaUrl, anoDaUrl, hojeSP, somarDias } from "@/lib/periodo";
import { fmtBRL, fmtDataBR, MONTH_NAMES } from "@/lib/format";
import { normalizarBusca, padraoDeBusca, parcelaTexto, totaisDaLista } from "@/lib/lancamentos";
import { hrefDoExtrato } from "@/lib/navegacao";
import { somarMeses } from "@/lib/projecao";
import { ActionButton } from "@/components/ActionButton";
import { AbasExtrato } from "@/components/AbasExtrato";
import { MonthSelector } from "@/components/MonthSelector";
import { PageHead } from "@/components/PageHead";
import { LancamentoActions } from "@/components/lancamentos/LancamentoActions";
import { PagarEmLote } from "@/components/lancamentos/PagarEmLote";
import { ValorDoTotal } from "@/components/ValorDoTotal";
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
    tipo?: string;
    cartao?: string;
  }>;
}) {
  const ctx = await exigirHousehold();

  const sp = await searchParams;
  const atual = periodoAtual();
  const mes = mesDaUrl(sp.mes, atual.mes);
  const ano = anoDaUrl(sp.ano, atual.ano);
  const { inicio, fimExclusivo } = rangeDoMes(mes, ano);

  const supabase = await createClient();
  // Fechamento: como foi o mês anterior, para comparar de relance. Só sem filtros (filtrado, a comparação seria
  // injusta); a consulta sai junto com as outras, não depois delas.
  const anterior = somarMeses({ mes, ano }, -1);
  const { inicio: inicioAnterior, fimExclusivo: fimAnterior } = rangeDoMes(anterior.mes, anterior.ano);
  const semFiltroNaUrl = !(sp.q ?? "").trim() && !sp.categoria && !sp.resp && !sp.situacao && !sp.tipo && !sp.cartao;
  // Com texto na busca, procura em todos os meses (o mês da tela não vale). O banco não ignora acento: o padrão traz um
  // superconjunto e a conferência exata é a de baixo, em memória. Limite para a busca curta ("a") não puxar o histórico.
  const LIMITE_DA_BUSCA = 500;
  const padrao = padraoDeBusca((sp.q ?? "").trim().slice(0, 80));
  const linhasAnterior = semFiltroNaUrl
    ? todasAsLinhas<Pick<Lancamento, "tipo" | "valor">>((de, ate) =>
        supabase
          .from("lancamentos")
          .select("tipo, valor")
          .eq("household_id", ctx.householdId)
          .gte("data", inicioAnterior)
          .lt("data", fimAnterior)
          .order("id")
          .range(de, ate)
          .returns<Pick<Lancamento, "tipo" | "valor">[]>(),
      ).catch(() => [])
    : null;
  const [todos, resCategorias, resFormasPagamento, resProjetos, resTransferencias, resContas, resCartoes] =
    await Promise.all([
      padrao
        ? supabase
            .from("lancamentos")
            .select("*")
            .eq("household_id", ctx.householdId)
            .or(`descricao.ilike.${padrao},fornecedor.ilike.${padrao}`)
            .order("data", { ascending: false })
            .order("id")
            .limit(LIMITE_DA_BUSCA)
            .returns<Lancamento[]>()
            .then(unwrap)
        : todasAsLinhas<Lancamento>((de, ate) =>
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
      carregarCartoes(supabase, ctx.householdId),
    ]);

  const transferencias = ausenteNoBanco(resTransferencias.error) ? [] : unwrap(resTransferencias);
  const contaPorId = new Map(resContas.contas.map((c) => [c.id, c.nome]));
  const cartaoPorId = new Map(resCartoes.cartoes.map((c) => [c.id, c.nome]));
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

  const norm = normalizarBusca;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const buscaGlobal = !!padrao;
  const buscaNoLimite = buscaGlobal && todos.length >= LIMITE_DA_BUSCA;
  const categoriaFiltro = categoriaPorId.has(sp.categoria ?? "") ? (sp.categoria ?? "") : "";
  const respFiltro =
    sp.resp === "casal" || ctx.members.some((m) => m.id === sp.resp) ? (sp.resp ?? "") : "";
  const situacaoFiltro = sp.situacao === "A Pagar" || sp.situacao === "Pago" ? sp.situacao : "";
  const tipoFiltro = sp.tipo === "Receita" || sp.tipo === "Despesa" ? sp.tipo : "";
  // Só um cartão da família vale; outro id na URL é ignorado.
  const cartaoFiltro = cartaoPorId.has(sp.cartao ?? "") ? (sp.cartao ?? "") : "";
  const qNorm = norm(q);
  const lista = todos.filter(
    (l) =>
      (!qNorm || norm(`${l.descricao} ${l.fornecedor ?? ""}`).includes(qNorm)) &&
      (!categoriaFiltro || l.categoria_id === categoriaFiltro) &&
      (!situacaoFiltro || l.status_pagamento === situacaoFiltro) &&
      (!tipoFiltro || l.tipo === tipoFiltro) &&
      (!cartaoFiltro || l.cartao_id === cartaoFiltro) &&
      (!respFiltro ||
        (respFiltro === "casal" ? l.resp_type === "casal" : l.resp_member_id === respFiltro)),
  );
  const nFiltros = [q, categoriaFiltro, respFiltro, situacaoFiltro, tipoFiltro, cartaoFiltro].filter(Boolean).length;
  const filtros = { q, cartao: cartaoFiltro, categoria: categoriaFiltro, tipo: tipoFiltro, situacao: situacaoFiltro, resp: respFiltro };
  // Os filtros ativos à vista, cada um com o seu ×: tirar um não mexe nos outros.
  const chipsAtivos = [
    q && { chave: "q" as const, rotulo: `“${q}”` },
    cartaoFiltro && { chave: "cartao" as const, rotulo: `Cartão: ${cartaoPorId.get(cartaoFiltro)}` },
    categoriaFiltro && { chave: "categoria" as const, rotulo: categoriaPorId.get(categoriaFiltro)?.nome ?? "Categoria" },
    tipoFiltro && { chave: "tipo" as const, rotulo: tipoFiltro === "Receita" ? "Receitas" : "Despesas" },
    situacaoFiltro && { chave: "situacao" as const, rotulo: situacaoFiltro === "Pago" ? "Pago / recebido" : "Em aberto" },
    respFiltro && {
      chave: "resp" as const,
      rotulo: respFiltro === "casal" ? ctx.householdName : (membroPorId.get(respFiltro)?.profiles?.display_name ?? "—"),
    },
  ].filter((c): c is { chave: "q" | "cartao" | "categoria" | "tipo" | "situacao" | "resp"; rotulo: string } => !!c);
  // Cartões para o filtro: os ativos, mais o escolhido e os que aparecem na lista, mesmo arquivados.
  const idsCartaoNaLista = new Set(todos.map((l) => l.cartao_id).filter(Boolean));
  const opcoesCartao = resCartoes.cartoes.filter((c) => !c.arquivado || c.id === cartaoFiltro || idsCartaoNaLista.has(c.id));
  const totais = totaisDaLista(lista);
  const totaisAnterior = nFiltros === 0 && linhasAnterior ? totaisDaLista(await linhasAnterior) : null;
  // Despesa e receita em aberto ficam em barras separadas: somar as duas (e marcar as duas "pagas") misturava o que
  // sai com o que entra.
  const abertas = lista.filter((l) => l.status_pagamento === "A Pagar");
  // Compra no cartão não entra no lote: ela é paga com a fatura (Cartões), que tira o valor da conta de uma vez.
  const barrasDeLote = [
    { receita: false, itens: abertas.filter((l) => l.tipo === "Despesa" && !l.cartao_id) },
    { receita: true, itens: abertas.filter((l) => l.tipo === "Receita") },
  ].filter((b) => b.itens.length > 1);
  const limparHref = hrefDoExtrato(mes, ano, {});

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

  // A lista já vem ordenada do dia mais novo ao mais antigo: cada dia vira um grupo com o saldo (receitas − despesas).
  const hoje = hojeSP();
  const ontem = somarDias(hoje, -1);
  const rotuloDoDia = (d: string) => (d === hoje ? `Hoje, ${fmtDataBR(d).slice(0, 5)}` : d === ontem ? `Ontem, ${fmtDataBR(d).slice(0, 5)}` : fmtDataBR(d));
  const diasDaLista: { data: string; itens: Lancamento[]; saldo: number }[] = [];
  for (const l of lista) {
    const ultimoDia = diasDaLista[diasDaLista.length - 1];
    if (ultimoDia?.data === l.data) ultimoDia.itens.push(l);
    else diasDaLista.push({ data: l.data, itens: [l], saldo: 0 });
  }
  for (const d of diasDaLista) d.saldo = totaisDaLista(d.itens).saldo;

  // `comData`: no mês cada dia tem seu cabeçalho; nos "últimos lançamentos" (meses antigos) a data fica na linha.
  function linha(l: Lancamento, comData = false) {
    const categoria = categoriaPorId.get(l.categoria_id);
    const forma = formaPorId.get(l.forma_pagamento_id);
    const parcela = parcelaTexto(l.parcela_num, l.parcela_total);
    const projeto = l.projeto_id ? projetoPorId.get(l.projeto_id) : undefined;
    const pago = l.status_pagamento === "Pago";
    // Por onde passou o dinheiro, com as iniciais da marca: o local ("Onde foi?"), senão o cartão, senão a conta.
    const onde =
      l.fornecedor?.trim() ||
      (l.cartao_id ? cartaoPorId.get(l.cartao_id) : undefined) ||
      (l.conta_id ? contaPorId.get(l.conta_id) : undefined);
    return (
      <div className="lanc-row" key={l.id}>
        <div className="list-main">
          <div className="list-title">
            {l.descricao}
            {parcela && <span className="parcela"> {parcela}</span>}
            {l.anexo_path && <Paperclip size={14} className="icone-anexo" aria-label="Tem comprovante" />}
          </div>
          <div className="list-meta">
            {[categoria?.nome ?? "Sem categoria", comData ? fmtDataBR(l.data) : null, projeto].filter(Boolean).join(" · ")}
          </div>
          <div className="list-meta">
            {[nomeResponsavel(l), forma?.nome].filter(Boolean).join(" · ")}
            {onde && (
              <>
                {" · "}
                <Monograma nome={onde} />
                {onde}
              </>
            )}
          </div>
        </div>
        <div className="lanc-side">
          <div className={`list-amount${l.tipo === "Receita" ? " receita" : ""}`}>
            {l.tipo === "Receita" ? "+" : "−"}
            {fmtBRL(l.valor)}
          </div>
          <div className={`status ${pago ? "pago" : "pendente"}`}>
            {pago ? <Check size={14} aria-hidden /> : <Clock size={14} aria-hidden />}
            {l.tipo === "Receita" ? (pago ? "Recebido" : "A receber") : pago ? "Pago" : "A pagar"}
          </div>
        </div>
        <LancamentoActions
          id={l.id}
          statusPagamento={l.status_pagamento}
          receita={l.tipo === "Receita"}
          naFatura={!!l.cartao_id}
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
      <AbasExtrato atual="lancamentos" mes={mes} ano={ano} comDivisao={ctx.members.length > 1} />

      <form method="get" action="/lancamentos" role="search" className="busca-extrato">
        <input type="hidden" name="mes" value={mes} />
        <input type="hidden" name="ano" value={ano} />
        {(["cartao", "categoria", "tipo", "situacao", "resp"] as const).map((k) =>
          filtros[k] ? <input key={k} type="hidden" name={k} value={filtros[k]} /> : null,
        )}
        <label htmlFor="busca-q" className="sr-only">
          Buscar em todos os meses
        </label>
        <Search size={18} aria-hidden className="busca-icone" />
        <input
          id="busca-q"
          name="q"
          type="search"
          className="form-control"
          placeholder="Buscar: descrição ou onde foi"
          defaultValue={q}
          key={q}
          maxLength={80}
          autoComplete="off"
          enterKeyHint="search"
        />
        <button type="submit" className="row-action-btn">
          Buscar
        </button>
      </form>

      {chipsAtivos.length > 0 && (
        <div className="chips" role="group" aria-label="Filtros ativos" style={{ marginBottom: 12 }}>
          {chipsAtivos.map((c) => (
            <Link
              key={c.chave}
              href={hrefDoExtrato(mes, ano, filtros, c.chave)}
              className="chip"
              aria-current="true"
              aria-label={`Tirar o filtro ${c.rotulo}`}
            >
              {c.rotulo} <X size={16} aria-hidden />
            </Link>
          ))}
          {chipsAtivos.length > 1 && (
            <Link href={limparHref} className="chip outra">
              Limpar tudo
            </Link>
          )}
        </div>
      )}

      {ctx.members.length > 1 && (
        <div className="chips" role="navigation" aria-label="Visão rápida do extrato" style={{ marginBottom: 12 }}>
          <Link
            href={`/lancamentos?mes=${mes}&ano=${ano}`}
            className="chip"
            aria-current={respFiltro === "" ? "page" : undefined}
          >
            Tudo
          </Link>
          <Link
            href={`/lancamentos?mes=${mes}&ano=${ano}&resp=casal`}
            className="chip"
            aria-current={respFiltro === "casal" ? "page" : undefined}
          >
            De todos
          </Link>
          <Link
            href={`/lancamentos?mes=${mes}&ano=${ano}&resp=${ctx.memberId}`}
            className="chip"
            aria-current={respFiltro === ctx.memberId ? "page" : undefined}
          >
            Só meu
          </Link>
        </div>
      )}

      <details className="card" key={`${q}|${categoriaFiltro}|${respFiltro}|${situacaoFiltro}|${tipoFiltro}|${cartaoFiltro}`}>
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
          Filtros{nFiltros > 0 && ` (${nFiltros})`}
        </summary>
        <form method="get" action="/lancamentos" style={{ marginTop: 14 }}>
          <input type="hidden" name="mes" value={mes} />
          <input type="hidden" name="ano" value={ano} />
          {q && <input type="hidden" name="q" value={q} />}
          {opcoesCartao.length > 0 && (
            <div className="form-group">
              <span className="form-label">Cartão</span>
              <div className="chips" role="group" aria-label="Cartão">
                {[{ id: "", nome: "Todos" }, ...opcoesCartao].map((op) => (
                  <label key={op.id} className="chip" style={{ cursor: "pointer" }}>
                    <input
                      type="radio"
                      name="cartao"
                      value={op.id}
                      defaultChecked={cartaoFiltro === op.id}
                      style={{ marginRight: 6 }}
                    />
                    {op.id && <Monograma nome={op.nome} />}
                    {op.nome}
                  </label>
                ))}
              </div>
            </div>
          )}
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
            <span className="form-label">Tipo</span>
            <div className="chips" role="group" aria-label="Tipo">
              {[
                { id: "", rotulo: "Todos" },
                { id: "Despesa", rotulo: "Despesas" },
                { id: "Receita", rotulo: "Receitas" },
              ].map((op) => (
                <label key={op.id} className="chip" style={{ cursor: "pointer" }}>
                  <input
                    type="radio"
                    name="tipo"
                    value={op.id}
                    defaultChecked={tipoFiltro === op.id}
                    style={{ marginRight: 6 }}
                  />
                  {op.rotulo}
                </label>
              ))}
            </div>
          </div>
          <div className="form-group">
            <span className="form-label">Situação</span>
            <div className="chips" role="group" aria-label="Situação">
              {[
                { id: "", rotulo: "Todas" },
                { id: "A Pagar", rotulo: "Em aberto" },
                { id: "Pago", rotulo: "Pago / recebido" },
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

      {buscaGlobal ? (
        <div style={{ fontSize: 12, color: "var(--ink-3)", margin: "0 4px 10px" }} role="status">
          {lista.length} {lista.length === 1 ? "resultado" : "resultados"} em todos os meses
          {buscaNoLimite && ". Só os mais recentes: escreva mais para achar os antigos"}
        </div>
      ) : (
        nFiltros > 0 &&
        todos.length > 0 && (
          <div style={{ fontSize: 12, color: "var(--ink-3)", margin: "0 4px 10px" }}>
            {lista.length} de {todos.length} {todos.length === 1 ? "lançamento" : "lançamentos"}
          </div>
        )
      )}

      {lista.length > 0 && (
        <div className="extrato-totais" role="group" aria-label={buscaGlobal ? "Totais da busca" : "Totais do período"}>
          <div className="receita">
            <span>Receitas</span>
            <strong>
              <ValorDoTotal valor={totais.receitas} />
            </strong>
          </div>
          <div className="despesa">
            <span>Despesas</span>
            <strong>
              <ValorDoTotal valor={totais.despesas} />
            </strong>
          </div>
          <div className={totais.saldo < 0 ? "despesa" : "receita"}>
            <span>Saldo</span>
            <strong>
              <ValorDoTotal valor={totais.saldo} comMais />
            </strong>
          </div>
        </div>
      )}

      {totaisAnterior && (totaisAnterior.receitas > 0 || totaisAnterior.despesas > 0) && (
        <p className="form-hint" style={{ margin: "-4px 4px 12px" }}>
          {MONTH_NAMES[anterior.mes - 1]}: receitas {fmtBRL(totaisAnterior.receitas)} · despesas {fmtBRL(totaisAnterior.despesas)} ·
          saldo {totaisAnterior.saldo < 0 ? "-" : ""}
          {fmtBRL(Math.abs(totaisAnterior.saldo))}
        </p>
      )}

      {barrasDeLote.map(({ receita, itens }) => {
        const total = itens.reduce((soma, l) => soma + Math.round(l.valor * 100), 0) / 100;
        return (
          <div className="card barra-lote" key={receita ? "receitas" : "despesas"}>
            <span>
              <strong>
                {itens.length} {receita ? "a receber" : "a pagar"}
              </strong>{" "}
              nesta lista · {fmtBRL(total)}
            </span>
            <PagarEmLote
              ids={itens.map((l) => l.id)}
              total={total}
              rotulo={receita ? "Marcar todas como recebidas" : "Marcar todas como pagas"}
              receita={receita}
            />
          </div>
        );
      })}

      {lista.length === 0 && (todos.length > 0 || buscaGlobal) ? (
        <div className="empty">
          <div className="empty-icon">🔎</div>
          <p>{buscaGlobal ? `Nada encontrado para “${q}” em nenhum mês.` : "Nenhum lançamento com esses filtros."}</p>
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
        <div className="card lista">
          {diasDaLista.map(({ data, itens, saldo }) => (
            <div key={data}>
              <div className="dia-cab">
                <span>{rotuloDoDia(data)}</span>
                <span>
                  {saldo > 0 ? "+" : saldo < 0 ? "-" : ""}
                  {fmtBRL(Math.abs(saldo))}
                </span>
              </div>
              {itens.map((l) => linha(l))}
            </div>
          ))}
        </div>
      )}

      {ultimos.length > 0 && (
        <div className="card lista">
          <div className="card-title">
            <Clock size={18} aria-hidden />
            Últimos lançamentos
          </div>
          {ultimos.map((l) => linha(l, true))}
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
                ariaLabel={`Excluir a transferência ${t.descricao}`}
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
