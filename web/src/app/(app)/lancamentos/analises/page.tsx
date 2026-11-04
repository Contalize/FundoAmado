import type { Metadata } from "next";
import Link from "next/link";
import { TrendingDown, TrendingUp } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { todasAsLinhas, unwrap } from "@/lib/consulta";
import { analisar, mesesDaSerie, serieDaCategoria } from "@/lib/analises";
import { ehUuid } from "@/lib/form";
import { rangeDoMes, periodoAtual, hojeSP, mesDaUrl, anoDaUrl } from "@/lib/periodo";
import { fmtBRL, fmtDataBR, MONTH_NAMES } from "@/lib/format";
import { AbasExtrato } from "@/components/AbasExtrato";
import { GraficoMeses } from "@/components/GraficoMeses";
import { MonthSelector } from "@/components/MonthSelector";
import { PageHead } from "@/components/PageHead";
import type { Categoria } from "@/lib/supabase/types";

const CATEGORIAS_VISIVEIS = 8;

interface Linha {
  data: string;
  valor: number;
  tipo: string;
  categoria_id: string;
  descricao: string;
}

export const metadata: Metadata = { title: "Análises" };

export default async function AnalisesPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; ano?: string; categoria?: string }>;
}) {
  const ctx = await exigirHousehold();
  const sp = await searchParams;
  const atualPeriodo = periodoAtual();
  const mes = mesDaUrl(sp.mes, atualPeriodo.mes);
  const ano = anoDaUrl(sp.ano, atualPeriodo.ano);

  // 6 meses terminando no escolhido: do 1º dia do mais antigo até o fim do escolhido.
  const primeiro = mesesDaSerie(mes, ano, 6)[0];
  const { inicio } = rangeDoMes(primeiro.mes, primeiro.ano);
  const { fimExclusivo } = rangeDoMes(mes, ano);

  const supabase = await createClient();
  const [linhas, resCategorias] = await Promise.all([
    // Em páginas: seis meses podem passar do limite de 1000 linhas do banco, e somar só parte seria mentir.
    todasAsLinhas<Linha>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("data, valor, tipo, categoria_id, descricao")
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

  const nomeCategoria = new Map(unwrap(resCategorias).map((c) => [c.id, c.nome]));
  // Mês em andamento: compara com o mesmo trecho do mês anterior (dia 1 até hoje), não com ele inteiro.
  const ateDia = mes === atualPeriodo.mes && ano === atualPeriodo.ano ? Number(hojeSP().slice(8, 10)) : undefined;
  const r = analisar(linhas, mes, ano, ateDia);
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
  // Mês em andamento contra a média de meses inteiros enganaria ("90% abaixo"): aí só os dois valores.
  const pctDaMedia =
    daCategoria && daCategoria.media > 0 && ateDia === undefined
      ? Math.round(((noMesCategoria - daCategoria.media) / daCategoria.media) * 100)
      : null;
  const semFiltro = `/lancamentos/analises?mes=${mes}&ano=${ano}`;

  return (
    <>
      <PageHead titulo="Extrato">
        <MonthSelector mes={mes} ano={ano} />
      </PageHead>
      <AbasExtrato atual="analises" mes={mes} ano={ano} />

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
          <Link href={semFiltro} className="card-link">
            Ver todas as categorias
          </Link>
        </div>
      )}

      {semDados ? (
        <div className="empty">
          <p>Ainda não há lançamentos nestes 6 meses para analisar.</p>
        </div>
      ) : (
        <div className="analises-grid">
          <div className="card">
            <div className="resumo-label">Gasto de {nomeMes}</div>
            <div className="resumo-valor">{fmtBRL(r.atual.despesa)}</div>
            {r.variacaoDespesaPct === null ? (
              <div className="resumo-sub">Sem gastos em {nomeMesAnterior} para comparar.</div>
            ) : (
              <div className={`variacao ${r.variacaoDespesaPct > 0 ? "alta" : "baixa"}`}>
                {r.variacaoDespesaPct > 0 ? <TrendingUp size={16} aria-hidden /> : <TrendingDown size={16} aria-hidden />}
                {Math.abs(Math.round(r.variacaoDespesaPct))}%{" "}
                {r.variacaoDespesaPct > 0 ? "a mais" : "a menos"} que em {nomeMesAnterior}
                {r.comparavel.ateDia ? ` no mesmo período (até o dia ${r.comparavel.ateDia})` : ""} (
                {fmtBRL(r.comparavel.anterior)})
              </div>
            )}
            {r.atual.receita > 0 && (
              <div className="resumo-sub">
                Receitas {fmtBRL(r.atual.receita)} · {r.atual.receita >= r.atual.despesa ? "sobrou" : "faltou"}{" "}
                {fmtBRL(Math.abs(r.atual.receita - r.atual.despesa))}
              </div>
            )}
          </div>

          <div className="card">
            <GraficoMeses serie={r.serie} mes={mes} ano={ano} />
          </div>

          <div className="card">
            <div className="card-title">Por categoria em {nomeMes}</div>
            {visiveis.length === 0 ? (
              <p className="list-meta">Sem despesas neste mês.</p>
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
                    e mais {resto.length} categoria(s): {fmtBRL(restoValor)}
                  </p>
                )}
              </>
            )}
          </div>

          <div className="card">
            <div className="card-title">Maiores gastos de {nomeMes}</div>
            {r.maiores.length === 0 ? (
              <p className="list-meta">Sem despesas neste mês.</p>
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
