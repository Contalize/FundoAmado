// Números da aba Análises do Extrato. Mesma regra do Início: o mês de um lançamento é a data dele
// (competência), e "despesa" é tudo que não é receita.

interface LinhaAnalise {
  data: string; // AAAA-MM-DD
  valor: number;
  tipo: string;
  categoria_id: string;
  descricao: string;
}

export interface MesAno {
  mes: number;
  ano: number;
}

// Os n meses que terminam em (mes, ano), do mais antigo ao mais novo.
export function mesesDaSerie(mes: number, ano: number, n = 6): MesAno[] {
  const serie: MesAno[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const indice = ano * 12 + (mes - 1) - i;
    serie.push({ mes: (indice % 12) + 1, ano: Math.floor(indice / 12) });
  }
  return serie;
}

const chave = (m: MesAno) => `${m.ano}-${String(m.mes).padStart(2, "0")}`;

export interface MesDaSerie extends MesAno {
  despesa: number;
  receita: number;
}

// Despesas e receitas de cada um dos n meses que terminam em (mes, ano), do mais antigo ao mais novo. O mês de
// um lançamento é a data dele (competência) e "despesa" é tudo que não é receita.
export function serieMensal(
  lancamentos: { data: string; valor: number; tipo: string }[],
  mes: number,
  ano: number,
  n = 6,
): MesDaSerie[] {
  const meses = mesesDaSerie(mes, ano, n);
  const totais = new Map(meses.map((m) => [chave(m), { despesa: 0, receita: 0 }]));
  for (const l of lancamentos) {
    const t = totais.get(l.data.slice(0, 7));
    if (!t) continue;
    if (l.tipo !== "Receita") t.despesa += l.valor;
    else t.receita += l.valor;
  }
  return meses.map((m) => ({ ...m, ...totais.get(chave(m))! }));
}

// Gasto de UMA categoria nos n meses que terminam em (mes, ano) e a média deles, para responder "subiu ou
// desceu?". Receita fica de fora (resgate de investimento não é gasto); mês sem gasto vale 0 e entra na média,
// que é a dos n meses mostrados.
export function serieDaCategoria(
  lancamentos: { data: string; valor: number; tipo: string; categoria_id: string }[],
  categoriaId: string,
  mes: number,
  ano: number,
  n = 6,
) {
  const serie = serieMensal(
    lancamentos.filter((l) => l.categoria_id === categoriaId && l.tipo !== "Receita"),
    mes,
    ano,
    n,
  );
  return { serie, media: serie.reduce((s, m) => s + m.despesa, 0) / n };
}

// `ateDia`: quando o mês ainda está em andamento, comparar 9 dias com um mês inteiro enganaria ("92% a
// menos"). Com ele, os DOIS meses só contam até esse dia, para a variação ser entre períodos iguais.
export function analisar(lancamentos: LinhaAnalise[], mes: number, ano: number, ateDia?: number) {
  const ehDespesa = (l: LinhaAnalise) => l.tipo !== "Receita";
  const serie = serieMensal(lancamentos, mes, ano, 6);
  const atual = serie[serie.length - 1];
  const anterior = serie[serie.length - 2];

  const doMes = lancamentos.filter((l) => l.data.startsWith(chave({ mes, ano })) && ehDespesa(l));
  const porId = new Map<string, number>();
  for (const l of doMes) porId.set(l.categoria_id, (porId.get(l.categoria_id) ?? 0) + l.valor);
  const porCategoria = [...porId.entries()]
    .map(([categoria_id, valor]) => ({ categoria_id, valor, pct: atual.despesa > 0 ? (valor / atual.despesa) * 100 : 0 }))
    .sort((a, b) => b.valor - a.valor);

  const somaDespesas = (m: MesAno) =>
    lancamentos
      .filter(
        (l) =>
          l.data.startsWith(chave(m)) && ehDespesa(l) && (ateDia === undefined || Number(l.data.slice(8, 10)) <= ateDia),
      )
      .reduce((s, l) => s + l.valor, 0);
  const comparavel = { atual: somaDespesas({ mes, ano }), anterior: somaDespesas(anterior), ateDia: ateDia ?? null };

  return {
    serie,
    atual: { despesa: atual.despesa, receita: atual.receita },
    anterior: { despesa: anterior.despesa, receita: anterior.receita },
    comparavel,
    // Sem gasto no período anterior não existe "x% a mais": a tela simplesmente não mostra a variação.
    variacaoDespesaPct:
      comparavel.anterior > 0 ? ((comparavel.atual - comparavel.anterior) / comparavel.anterior) * 100 : null,
    porCategoria,
    maiores: [...doMes].sort((a, b) => b.valor - a.valor).slice(0, 5),
  };
}
