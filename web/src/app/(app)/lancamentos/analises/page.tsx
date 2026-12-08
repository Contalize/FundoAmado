import type { Metadata } from "next";
import Link from "next/link";
import { TrendingDown, TrendingUp } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { todasAsLinhas, unwrap } from "@/lib/consulta";
import {
  analisar,
  filtrarPorVisao,
  historicoTresBaldesAnual,
  mesesDaSerie,
  porOnde,
  resumirJornadaMes,
  serieDaCategoria,
  type VisaoAnalise,
} from "@/lib/analises";
import { ehUuid } from "@/lib/form";
import { rangeDoMes, periodoAtual, hojeSP, mesDaUrl, anoDaUrl } from "@/lib/periodo";
import { fmtBRL, fmtDataBR, MONTH_NAMES } from "@/lib/format";
import { AbasExtrato } from "@/components/AbasExtrato";
import { GraficoMeses } from "@/components/GraficoMeses";
import { MonthSelector } from "@/components/MonthSelector";
import { PageHead } from "@/components/PageHead";
import { Monograma } from "@/components/Monograma";
import type { Categoria } from "@/lib/supabase/types";

const CATEGORIAS_VISIVEIS = 8;

interface Linha {
  data: string;
  valor: number;
  tipo: string;
  categoria_id: string;
  descricao: string;
  resp_type?: string;
  resp_member_id?: string | null;
  split_pct?: number | null;
  recorrente_id?: string | null;
  projeto_id?: string | null;
  fornecedor?: string | null;
}

export const metadata: Metadata = { title: "Análises" };

const VISOES_VALIDAS: readonly VisaoAnalise[] = ["tudo", "meu", "casa", "privado"];

export default async function AnalisesPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; ano?: string; categoria?: string; visao?: string }>;
}) {
  const ctx = await exigirHousehold();
  const sp = await searchParams;
  const atualPeriodo = periodoAtual();
  const mes = mesDaUrl(sp.mes, atualPeriodo.mes);
  const ano = anoDaUrl(sp.ano, atualPeriodo.ano);
  const visao: VisaoAnalise = (VISOES_VALIDAS as readonly string[]).includes(sp.visao ?? "")
    ? (sp.visao as VisaoAnalise)
    : "tudo";

  // 12 meses terminando no escolhido: do 1º dia do mais antigo até o fim do escolhido.
  const primeiro = mesesDaSerie(mes, ano, 12)[0];
  const { inicio } = rangeDoMes(primeiro.mes, primeiro.ano);
  const { fimExclusivo } = rangeDoMes(mes, ano);

  const supabase = await createClient();
  const [linhasBrutas, resCategorias] = await Promise.all([
    // Em páginas: seis meses podem passar do limite de 1000 linhas do banco, e somar só parte seria mentir.
    todasAsLinhas<Linha>((de, ate) =>
      supabase
        .from("lancamentos")
        .select(
          "data, valor, tipo, categoria_id, descricao, resp_type, resp_member_id, split_pct, recorrente_id, projeto_id, fornecedor",
        )
        .eq("household_id", ctx.householdId)
        .gte("data", inicio)
        .lt("data", fimExclusivo)
        .order("data")
        .order("id")
        .range(de, ate)
        .returns<Linha[]>(),
    ),
    supabase
      .from("categorias")
      .select("id, household_id, nome, nivel1, nivel2")
      .eq("household_id", ctx.householdId)
      .returns<Categoria[]>(),
  ]);

  const categoriasLista = unwrap(resCategorias);
  const nomeCategoria = new Map(categoriasLista.map((c) => [c.id, c.nome]));
  const nivel1Categoria = new Map(categoriasLista.map((c) => [c.id, c.nivel1]));

  const linhas = filtrarPorVisao(linhasBrutas, visao, {
    memberId: ctx.memberId,
    primeiroMemberId: ctx.members[0]?.id,
    totalMembros: ctx.members.length,
  });

  // Mês em andamento: compara com o mesmo trecho do mês anterior (dia 1 até hoje), não com ele inteiro.
  const ateDia = mes === atualPeriodo.mes && ano === atualPeriodo.ano ? Number(hojeSP().slice(8, 10)) : undefined;
  const r = analisar(linhas, mes, ano, ateDia);
  const chaveMesAtual = `${ano}-${String(mes).padStart(2, "0")}`;
  const frentesJornada = resumirJornadaMes(
    linhas.filter((l) => l.data.startsWith(chaveMesAtual) && l.tipo !== "Receita"),
    nomeCategoria,
    nivel1Categoria,
  );
  const baldesHistorico = historicoTresBaldesAnual(linhas, mes, ano, 12);
  const baldeMesAtual = baldesHistorico.meses[baldesHistorico.meses.length - 1];
  const mesAnterior = r.serie[r.serie.length - 2];
  const nomeMes = MONTH_NAMES[mes - 1].toLowerCase();
  const nomeMesAnterior = MONTH_NAMES[mesAnterior.mes - 1].toLowerCase();

  const visiveis = r.porCategoria.slice(0, CATEGORIAS_VISIVEIS);
  const resto = r.porCategoria.slice(CATEGORIAS_VISIVEIS);
  const restoValor = resto.reduce((s, c) => s + c.valor, 0);

  const semDados = linhas.length === 0;

  // Categoria tocada na lista (?categoria=): os 6 meses só dela, das mesmas linhas já lidas. Só vale id de
  // categoria da família; qualquer outro valor é ignorado e a página fica como sempre.
  const categoriaId = ehUuid(sp.categoria) && nomeCategoria.has(sp.categoria) ? sp.categoria : null;
  const daCategoria = categoriaId ? serieDaCategoria(linhas, categoriaId, mes, ano) : null;
  const noMesCategoria = daCategoria ? daCategoria.serie[daCategoria.serie.length - 1].despesa : 0;
  // "Por onde": o mês da categoria por local (iFood, Rappi), das mesmas linhas e na mesma visão; soma o total exato.
  const ondeCategoria = categoriaId ? porOnde(linhas, categoriaId, mes, ano) : null;
  // Mês em andamento contra a média de meses inteiros enganaria ("90% abaixo"): aí só os dois valores.
  const pctDaMedia =
    daCategoria && daCategoria.media > 0 && ateDia === undefined
      ? Math.round(((noMesCategoria - daCategoria.media) / daCategoria.media) * 100)
      : null;
  const sufixoVisao = visao !== "tudo" ? `&visao=${visao}` : "";
  const semFiltro = `/lancamentos/analises?mes=${mes}&ano=${ano}${sufixoVisao}`;

  return (
    <>
      <PageHead titulo="Análises">
        <MonthSelector mes={mes} ano={ano} />
      </PageHead>
      <AbasExtrato atual="analises" mes={mes} ano={ano} comDivisao={ctx.members.length > 1} />

      {ctx.members.length > 1 && (
        <div className="chips" role="navigation" aria-label="Lente de análise" style={{ marginBottom: 12 }}>
          {(
            [
              { id: "tudo", rotulo: "Visão Geral" },
              { id: "meu", rotulo: "Meu Lado (Minha Cota + Privados)" },
              { id: "casa", rotulo: "De todos" },
              { id: "privado", rotulo: "Só meu" },
            ] as const
          ).map((op) => {
            const ativo = visao === op.id;
            const href = `/lancamentos/analises?mes=${mes}&ano=${ano}${op.id !== "tudo" ? `&visao=${op.id}` : ""}`;
            return (
              <Link
                key={op.id}
                href={href}
                className="chip"
                aria-current={ativo ? "page" : undefined}
              >
                {op.rotulo}
              </Link>
            );
          })}
        </div>
      )}

      {daCategoria && categoriaId && !semDados && (
        // Âncora: o toque vem da lista mais abaixo e, sem ela, o bloco abriria fora da tela. A margem tira o
        // título de baixo do cabeçalho fixo do desktop. Tom neutro de propósito (Ψ8): é um fato, não uma bronca.
        <div id="categoria" className="card" style={{ scrollMarginTop: 80 }}>
          <GraficoMeses
            serie={daCategoria.serie}
            mes={mes}
            ano={ano}
            titulo={`${nomeCategoria.get(categoriaId)} nos últimos 6 meses`}
          />
          {daCategoria.media === 0 ? (
            <div className="resumo-sub">Sem gastos nesta categoria nestes 6 meses.</div>
          ) : (
            <>
              <div className="resumo-sub">Média dos 6 meses: {fmtBRL(daCategoria.media)} por mês.</div>
              <div className="resumo-sub">
                {MONTH_NAMES[mes - 1]}
                {ateDia !== undefined ? ` até o dia ${ateDia}` : ""}: {fmtBRL(noMesCategoria)}
                {pctDaMedia === null
                  ? " (o mês ainda não acabou)."
                  : pctDaMedia === 0
                    ? ", na média."
                    : `, ${Math.abs(pctDaMedia)}% ${pctDaMedia > 0 ? "acima" : "abaixo"} da média.`}
              </div>
            </>
          )}
          {ondeCategoria && ondeCategoria.total > 0 && (
            <div style={{ marginTop: 14 }}>
              <div className="card-title" style={{ fontSize: 15 }}>
                Por onde em {nomeMes}
              </div>
              {ondeCategoria.lugares.length === 0 ? (
                <p className="list-meta">
                  Nenhum local informado ({fmtBRL(ondeCategoria.semLocal)}). Ao lançar, toque em “Onde foi?”.
                </p>
              ) : (
                <>
                  {[
                    ...ondeCategoria.lugares.map((l) => ({ ...l, marca: true })),
                    ...(ondeCategoria.outros
                      ? [{ nome: `e mais ${ondeCategoria.outros.n} ${ondeCategoria.outros.n === 1 ? "local" : "locais"}`, valor: ondeCategoria.outros.valor }]
                      : []),
                    ...(ondeCategoria.semLocal > 0 ? [{ nome: "Sem local informado", valor: ondeCategoria.semLocal }] : []),
                  ].map((l) => {
                    const pct = (l.valor / ondeCategoria.total) * 100;
                    return (
                      <div key={l.nome} className="bar-row">
                        <div className="bar-head">
                          <span className="bar-head-nome">
                            {"marca" in l && <Monograma nome={l.nome} />}
                            {l.nome}
                          </span>
                          <span className="bar-head-valor">
                            {fmtBRL(l.valor)} <span>· {Math.round(pct)}%</span>
                          </span>
                        </div>
                        <div className="budget-bar">
                          <div className="budget-fill casal" style={{ width: `${pct.toFixed(0)}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}
          <Link href={semFiltro} className="card-link">
            Ver todas as categorias
          </Link>
        </div>
      )}

      {semDados ? (
        <div className="empty">
          <p>Ainda não há lançamentos para analisar.</p>
        </div>
      ) : (
        <div className="analises-grid">
          <div className="card">
            <div className="resumo-label">Gasto de {nomeMes}</div>
            <div className="resumo-valor">{fmtBRL(r.atual.despesa)}</div>
            {r.variacaoDespesaPct === null ? (
              <div className="resumo-sub">
                {r.comparavel.atual === 0
                  ? `Nenhum gasto lançado em ${nomeMes}${r.comparavel.ateDia ? ` até o dia ${r.comparavel.ateDia}` : ""}.`
                  : `Sem gastos em ${nomeMesAnterior} para comparar.`}
              </div>
            ) : (
              <div className={`variacao ${r.variacaoDespesaPct > 0 ? "alta" : "baixa"}`}>
                {r.variacaoDespesaPct > 0 ? <TrendingUp size={16} aria-hidden /> : <TrendingDown size={16} aria-hidden />}
                {Math.abs(Math.round(r.variacaoDespesaPct))}%{" "}
                {r.variacaoDespesaPct > 0 ? "a mais" : "a menos"} que em {nomeMesAnterior}
                {r.comparavel.ateDia ? ` no mesmo período (até o dia ${r.comparavel.ateDia})` : ""}:{" "}
                {fmtBRL(r.comparavel.atual)} contra {fmtBRL(r.comparavel.anterior)}
              </div>
            )}
            {r.atual.receita > 0 && (
              <div className="resumo-sub">
                Receitas {fmtBRL(r.atual.receita)} · {r.atual.receita >= r.atual.despesa ? "sobrou" : "faltou"}{" "}
                {fmtBRL(Math.abs(r.atual.receita - r.atual.despesa))}
              </div>
            )}
            {r.atual.despesa === 0 && (
              <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 8 }}>
                <Link href="/lancamentos/novo" className="card-link" style={{ marginTop: 0 }}>
                  + Adicionar gasto
                </Link>
                <Link href={`/lancamentos/importar?mes=${mes}&ano=${ano}`} className="card-link" style={{ marginTop: 0 }}>
                  Importar extrato
                </Link>
              </div>
            )}
          </div>

          <div className="card">
            <GraficoMeses serie={r.serie} mes={mes} ano={ano} />
          </div>

          <div className="card">
            <div className="card-title">Mapa da jornada em {nomeMes}</div>
            {frentesJornada.every((f) => f.valor === 0) ? (
              <>
                <p className="list-meta">Sem despesas neste mês.</p>
                <Link href="/lancamentos/novo" className="card-link">
                  + Adicionar gasto
                </Link>
              </>
            ) : (
              frentesJornada.map((f) => (
                <div key={f.id} className="bar-row">
                  <div className="bar-head">
                    <span className="bar-head-nome">{f.titulo}</span>
                    <span className="bar-head-valor">
                      {fmtBRL(f.valor)} <span>· {Math.round(f.pct)}%</span>
                    </span>
                  </div>
                  <div className="list-meta" style={{ marginBottom: 4 }}>
                    {f.subtitulo}
                  </div>
                  <div className="budget-bar">
                    <div className="budget-fill casal" style={{ width: `${f.pct.toFixed(0)}%` }} />
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="card">
            <div className="card-title">Equilíbrio dos 3 Baldes &amp; Poupança</div>
            <p className="list-meta" style={{ marginTop: -4, marginBottom: 12 }}>
              Regra 50/30/20 adaptada: Fixos e Moradia (ideal ≤ 50%), Futuro e Projetos (ideal ≥ 20%) e Estilo Flexível (ideal ≤ 30%).
            </p>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, marginBottom: 14 }}>
              <div style={{ padding: 10, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: 12, color: "var(--ink-3)", fontWeight: 600 }}>1. Fixos ({baldeMesAtual?.pctFixos ?? 0}%)</div>
                <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2, color: "var(--ink-1)" }}>
                  {fmtBRL(baldeMesAtual?.fixos ?? 0)}
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: 12, color: "var(--ink-3)", fontWeight: 600 }}>2. Futuro &amp; projetos ({baldeMesAtual?.pctFuturo ?? 0}%)</div>
                <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2, color: "var(--teal-dk)" }}>
                  {fmtBRL(baldeMesAtual?.futuro ?? 0)}
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: 12, color: "var(--ink-3)", fontWeight: 600 }}>3. Flexível ({baldeMesAtual?.pctFlex ?? 0}%)</div>
                <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2, color: "var(--amber)" }}>
                  {fmtBRL(baldeMesAtual?.flex ?? 0)}
                </div>
              </div>
              <div style={{ padding: 10, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
                <div style={{ fontSize: 12, color: "var(--ink-3)", fontWeight: 600 }}>Taxa de poupança</div>
                {/* Sem receita no mês não há taxa: "0%" em verde passaria por resultado. */}
                {baldeMesAtual && baldeMesAtual.receita > 0 ? (
                  <div style={{ fontSize: 16, fontWeight: 800, marginTop: 2, color: baldeMesAtual.taxaPoupancaPct >= 0 ? "var(--receita-txt)" : "var(--amber)" }}>
                    {baldeMesAtual.taxaPoupancaPct}%
                  </div>
                ) : (
                  <div style={{ fontSize: 12, marginTop: 4, color: "var(--ink-3)" }}>Sem receita lançada</div>
                )}
              </div>
            </div>

            <div style={{ fontSize: 12, color: "var(--ink-3)", borderTop: "1px solid var(--border-subtle)", paddingTop: 10 }}>
              {baldesHistorico.totalReceitaAno > 0 ? (
                <>
                  Acumulado em 12 meses: receitas <strong>{fmtBRL(baldesHistorico.totalReceitaAno)}</strong> · Despesas <strong>{fmtBRL(baldesHistorico.totalDespesasAno)}</strong> · Poupança Líquida: <strong style={{ color: baldesHistorico.totalPoupadoAno >= 0 ? "var(--receita-txt)" : "var(--amber)" }}>{fmtBRL(baldesHistorico.totalPoupadoAno)}</strong> (Média {baldesHistorico.mediaTaxaPoupanca}%/mês)
                </>
              ) : (
                // Sem receita lançada, "poupança = −despesas" seria um prejuízo que não existe.
                <>
                  Acumulado em 12 meses: Despesas <strong>{fmtBRL(baldesHistorico.totalDespesasAno)}</strong>. Sem receitas
                  lançadas, não dá para calcular a poupança.
                </>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-title">Por categoria em {nomeMes}</div>
            {visiveis.length === 0 ? (
              <>
                <p className="list-meta">Sem despesas neste mês.</p>
                <Link href="/lancamentos/novo" className="card-link">
                  + Adicionar gasto
                </Link>
              </>
            ) : (
              <>
                {visiveis.map((c) => {
                  const nome = nomeCategoria.get(c.categoria_id);
                  const conteudo = (
                    <>
                      <div className="bar-head">
                        <span className="bar-head-nome">{nome ?? "Sem categoria"}</span>
                        <span className="bar-head-valor">
                          {fmtBRL(c.valor)} <span>· {Math.round(c.pct)}%</span>
                        </span>
                      </div>
                      <div className="budget-bar">
                        <div className="budget-fill casal" style={{ width: `${c.pct.toFixed(0)}%` }} />
                      </div>
                    </>
                  );
                  // Tocar na categoria abre os 6 meses só dela no topo. Sem categoria conhecida não há o que abrir.
                  return nome ? (
                    <Link
                      key={c.categoria_id}
                      href={`${semFiltro}&categoria=${c.categoria_id}#categoria`}
                      className="bar-row"
                    >
                      {conteudo}
                    </Link>
                  ) : (
                    <div key={c.categoria_id} className="bar-row">
                      {conteudo}
                    </div>
                  );
                })}
                {resto.length > 0 && (
                  <p className="list-meta">
                    e mais {resto.length} {resto.length === 1 ? "categoria" : "categorias"}: {fmtBRL(restoValor)}
                  </p>
                )}
              </>
            )}
          </div>

          <div className="card">
            <div className="card-title">Maiores gastos de {nomeMes}</div>
            {r.maiores.length === 0 ? (
              <>
                <p className="list-meta">Sem despesas neste mês.</p>
                <Link href="/lancamentos/novo" className="card-link">
                  + Adicionar gasto
                </Link>
              </>
            ) : (
              r.maiores.map((l, i) => (
                <div key={i} className="list-row">
                  <div className="list-main">
                    <div className="list-title">{l.descricao}</div>
                    <div className="list-meta">
                      {fmtDataBR(l.data)} · {nomeCategoria.get(l.categoria_id) ?? "Sem categoria"}
                    </div>
                  </div>
                  <span className="list-amount">{fmtBRL(l.valor)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
}
