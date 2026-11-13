import { fmtBRL, fmtBRLCompacto, MONTH_NAMES, mesCurto } from "@/lib/format";
import type { MesDaSerie } from "@/lib/analises";

interface Props {
  serie: MesDaSerie[];
  // O mês que a pessoa está vendo: fica em destaque, os outros recuam (ênfase, não um arco-íris).
  mes: number;
  ano: number;
  titulo?: string;
}

// Despesas (e receitas, se houver) dos últimos meses, em colunas. Duas séries levam legenda; o valor aparece
// só em cima da coluna das despesas, e a tabela escondida (leitor de tela) traz todos os números.
export function GraficoMeses({ serie, mes, ano, titulo = "Últimos 6 meses" }: Props) {
  const maximo = Math.max(...serie.flatMap((s) => [s.despesa, s.receita]), 1);
  const temReceitas = serie.some((s) => s.receita > 0);
  const mesesComGasto = serie.filter((s) => s.despesa > 0);
  const mediaGasto =
    mesesComGasto.length > 0
      ? Math.round((mesesComGasto.reduce((s, m) => s + m.despesa, 0) / mesesComGasto.length) * 100) / 100
      : 0;
  const primeiroAtivoIdx = serie.findIndex((s) => s.despesa > 0 || s.receita > 0);
  const temMesSemLancamento =
    primeiroAtivoIdx >= 0 && serie.slice(primeiroAtivoIdx + 1).some((s) => s.despesa === 0 && s.receita === 0);

  return (
    <>
      <div className="card-title">{titulo}</div>
      <div className="legenda">
        <span className="legenda-item">
          <span className="amostra despesa" /> Despesas
        </span>
        {temReceitas && (
          <span className="legenda-item">
            <span className="amostra receita" /> Receitas
          </span>
        )}
        {mediaGasto > 0 && (
          <span className="legenda-item" style={{ marginLeft: "auto" }}>
            Média: {fmtBRLCompacto(mediaGasto)}/mês
          </span>
        )}
      </div>
      <div className="grafico">
        {serie.map((s) => (
          <div key={`${s.ano}-${s.mes}`} className={`grafico-col${s.mes === mes && s.ano === ano ? " atual" : ""}`}>
            {/* Mês sem nenhum lançamento mostra "—", não "0": 0 parece economia, e quase sempre é falta de lançar. */}
            <div className="grafico-valor">{s.despesa === 0 && s.receita === 0 ? "—" : fmtBRLCompacto(s.despesa)}</div>
            <div className="grafico-barras" aria-hidden>
              <div className="barra despesa" style={{ height: `${(s.despesa / maximo) * 100}%` }} />
              {temReceitas && <div className="barra receita" style={{ height: `${(s.receita / maximo) * 100}%` }} />}
            </div>
            <div className="grafico-mes">{mesCurto(s.mes)}</div>
          </div>
        ))}
      </div>
      {temMesSemLancamento && (
        <div className="resumo-sub" style={{ marginTop: 8 }}>
          Mês com &ldquo;—&rdquo; ainda não tem lançamentos registrados.
        </div>
      )}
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
          {serie.map((s) => (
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
    </>
  );
}
