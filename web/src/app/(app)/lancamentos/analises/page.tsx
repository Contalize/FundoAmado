import { TrendingDown, TrendingUp } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { todasAsLinhas, unwrap } from "@/lib/consulta";
import { analisar, mesesDaSerie } from "@/lib/analises";
import { rangeDoMes, periodoAtual, hojeSP } from "@/lib/periodo";
import { fmtBRL, fmtBRLCompacto, fmtDataBR, MONTH_NAMES, mesCurto } from "@/lib/format";
import { AbasExtrato } from "@/components/AbasExtrato";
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

export default async function AnalisesPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; ano?: string }>;
}) {
  const ctx = await exigirHousehold();
  const sp = await searchParams;
  const atualPeriodo = periodoAtual();
  const mes = Number(sp.mes) || atualPeriodo.mes;
  const ano = Number(sp.ano) || atualPeriodo.ano;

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

  const maxSerie = Math.max(...r.serie.flatMap((s) => [s.despesa, s.receita]), 1);
  const temReceitas = r.serie.some((s) => s.receita > 0);
  const semDados = linhas.length === 0;

  return (
    <>
      <PageHead titulo="Extrato">
        <MonthSelector mes={mes} ano={ano} />
      </PageHead>
      <AbasExtrato atual="analises" mes={mes} ano={ano} />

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
            <div className="card-title">Últimos 6 meses</div>
            <div className="legenda">
              <span className="legenda-item">
                <span className="amostra despesa" /> Despesas
              </span>
              {temReceitas && (
                <span className="legenda-item">
                  <span className="amostra receita" /> Receitas
                </span>
              )}
            </div>
            <div className="grafico">
              {r.serie.map((s) => (
                <div key={`${s.ano}-${s.mes}`} className={`grafico-col${s.mes === mes && s.ano === ano ? " atual" : ""}`}>
                  <div className="grafico-valor">{fmtBRLCompacto(s.despesa)}</div>
                  <div className="grafico-barras" aria-hidden>
                    <div className="barra despesa" style={{ height: `${(s.despesa / maxSerie) * 100}%` }} />
                    {temReceitas && <div className="barra receita" style={{ height: `${(s.receita / maxSerie) * 100}%` }} />}
                  </div>
                  <div className="grafico-mes">{mesCurto(s.mes)}</div>
                </div>
              ))}
            </div>
            <table className="sr-only">
              <caption>Despesas e receitas por mês</caption>
              <thead>
                <tr>
                  <th>Mês</th>
                  <th>Despesas</th>
                  <th>Receitas</th>
                </tr>
              </thead>
              <tbody>
                {r.serie.map((s) => (
                  <tr key={`${s.ano}-${s.mes}`}>
                    <td>
                      {MONTH_NAMES[s.mes - 1]} de {s.ano}
                    </td>
                    <td>{fmtBRL(s.despesa)}</td>
                    <td>{fmtBRL(s.receita)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="card">
            <div className="card-title">Por categoria em {nomeMes}</div>
            {visiveis.length === 0 ? (
              <p className="list-meta">Sem despesas neste mês.</p>
            ) : (
              <>
                {visiveis.map((c) => (
                  <div key={c.categoria_id} className="bar-row">
                    <div className="bar-head">
                      <span className="bar-head-nome">{nomeCategoria.get(c.categoria_id) ?? "Sem categoria"}</span>
                      <span className="bar-head-valor">
                        {fmtBRL(c.valor)} <span>· {Math.round(c.pct)}%</span>
                      </span>
                    </div>
                    <div className="budget-bar">
                      <div className="budget-fill casal" style={{ width: `${c.pct.toFixed(0)}%` }} />
                    </div>
                  </div>
                ))}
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
