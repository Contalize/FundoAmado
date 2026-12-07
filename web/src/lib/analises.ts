import { agruparLugares } from "@/lib/lancamento-rapido";

// Números da aba Análises do Extrato. Mesma regra do Início: o mês de um lançamento é a data dele
// (competência), e "despesa" é tudo que não é receita.

interface LinhaAnalise {
  data: string; // AAAA-MM-DD
  valor: number;
  tipo: string;
  categoria_id: string;
  descricao: string;
  resp_type?: string;
  resp_member_id?: string | null;
  split_pct?: number | null;
  recorrente_id?: string | null;
  projeto_id?: string | null;
}

export type VisaoAnalise = "tudo" | "meu" | "casa" | "privado";

// Filtra e pondera os lançamentos conforme a lente escolhida pela pessoa:
// - "tudo": 100% da casa + 100% dos seus individuais
// - "meu": 100% dos seus individuais + apenas a SUA cota nas despesas da casa (ex.: 50% no casal, 33,33% no trisal)
// - "casa": somente o rateio compartilhado (exclui jantares privados com amigos e gastos pessoais)
// - "privado": somente os seus gastos estritamente individuais
export function filtrarPorVisao<T extends LinhaAnalise>(
  lancamentos: T[],
  visao: VisaoAnalise,
  opcoes: { memberId: string; primeiroMemberId?: string; totalMembros: number },
): T[] {
  if (visao === "tudo") return lancamentos;
  if (visao === "casa") {
    return lancamentos.filter((l) => l.resp_type === "casal");
  }
  if (visao === "privado") {
    return lancamentos.filter(
      (l) => l.resp_type === "member" && (!l.resp_member_id || l.resp_member_id === opcoes.memberId),
    );
  }
  // visao === "meu": individuais (100%) + cota proporcional na casa
  const n = Math.max(1, opcoes.totalMembros);
  return lancamentos
    .filter(
      (l) =>
        l.resp_type === "casal" ||
        (l.resp_type === "member" && (!l.resp_member_id || l.resp_member_id === opcoes.memberId)),
    )
    .map((l) => {
      if (l.resp_type !== "casal") return l;
      let cota = 1 / n;
      if (n === 2 && typeof l.split_pct === "number") {
        const ehPrimeiro = opcoes.primeiroMemberId ? opcoes.memberId === opcoes.primeiroMemberId : true;
        cota = (ehPrimeiro ? l.split_pct : 100 - l.split_pct) / 100;
      }
      const valorCota = Math.round(l.valor * cota * 100) / 100;
      return { ...l, valor: valorCota };
    });
}

export interface FrenteJornada {
  id: "moradia" | "mercado" | "projetos" | "estilo";
  titulo: string;
  subtitulo: string;
  valor: number;
  pct: number;
}

const REGEX_MERCADO = /mercado|supermercado|feira|hortifruti|padaria|acougue|açougue|atacad|despensa|alimenta/i;
const REGEX_MORADIA = /\bmoradia\b|\bcasa\b|\bcasas\b|aluguel|condom|agua|água|luz|energia|gas|gás|internet|iptu|faxina/i;

// Agrupa as despesas do mês nas 4 grandes frentes da jornada (Moradia & Fixos, Mercado & Dia a Dia,
// Projetos/Viagens/Sonhos e Estilo de Vida/Pessoal).
export function resumirJornadaMes(
  despesasDoMes: LinhaAnalise[],
  nomePorCategoria: Map<string, string>,
  nivel1PorCategoria: Map<string, string>,
): FrenteJornada[] {
  let moradia = 0;
  let mercado = 0;
  let projetos = 0;
  let estilo = 0;

  for (const l of despesasDoMes) {
    if (l.tipo === "Receita") continue;
    const nomeCat = nomePorCategoria.get(l.categoria_id) ?? "";
    const nivel1 = nivel1PorCategoria.get(l.categoria_id) ?? "";

    if (l.projeto_id) {
      projetos += l.valor;
    } else if (REGEX_MERCADO.test(nomeCat) || REGEX_MERCADO.test(l.descricao)) {
      mercado += l.valor;
    } else if (l.recorrente_id || nivel1 === "Despesa Fixa" || REGEX_MORADIA.test(nomeCat)) {
      moradia += l.valor;
    } else {
      estilo += l.valor;
    }
  }

  const total = moradia + mercado + projetos + estilo;
  const pct = (v: number) => (total > 0 ? (v / total) * 100 : 0);

  return [
    {
      id: "moradia",
      titulo: "Moradia & Contas Fixas",
      subtitulo: "Água, luz, aluguel, internet e fixos",
      valor: Math.round(moradia * 100) / 100,
      pct: pct(moradia),
    },
    {
      id: "mercado",
      titulo: "Mercado & Abastecimento",
      subtitulo: "Supermercado, feira, padaria e despensa",
      valor: Math.round(mercado * 100) / 100,
      pct: pct(mercado),
    },
    {
      id: "projetos",
      titulo: "Projetos, Viagens & Conquistas",
      subtitulo: "Imóvel, casamento, reforma e viagens",
      valor: Math.round(projetos * 100) / 100,
      pct: pct(projetos),
    },
    {
      id: "estilo",
      titulo: "Estilo de Vida & Pessoal",
      subtitulo: "Restaurantes, lazer, saúde e outros",
      valor: Math.round(estilo * 100) / 100,
      pct: pct(estilo),
    },
  ];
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

// "Por onde": o gasto de UMA categoria no mês, por local (lancamentos.fornecedor), com grafias iguais juntas
// ("iFood", "ifood "). Os 5 maiores aparecem; o resto vira "e mais N"; o que não tem local fica em semLocal. Tudo em
// centavos inteiros: as linhas somam exatamente o total da categoria no mês.
export function porOnde(
  lancamentos: { data: string; valor: number; tipo: string; categoria_id: string; fornecedor?: string | null }[],
  categoriaId: string,
  mes: number,
  ano: number,
  max = 5,
) {
  const doMes = `${ano}-${String(mes).padStart(2, "0")}`;
  const linhas = lancamentos.filter((l) => l.categoria_id === categoriaId && l.tipo !== "Receita" && l.data.startsWith(doMes));
  const centavos = (v: number) => Math.round(v * 100);
  const total = linhas.reduce((s, l) => s + centavos(l.valor), 0);
  const grupos = agruparLugares(linhas, (l) => l.fornecedor, (l) => centavos(l.valor)).sort(
    (a, b) => b.total - a.total || a.nome.localeCompare(b.nome),
  );
  const comLocal = grupos.reduce((s, g) => s + g.total, 0);
  const resto = grupos.slice(max);
  return {
    lugares: grupos.slice(0, max).map((g) => ({ nome: g.nome, valor: g.total / 100 })),
    outros: resto.length > 0 ? { n: resto.length, valor: resto.reduce((s, g) => s + g.total, 0) / 100 } : null,
    semLocal: (total - comLocal) / 100,
    total: total / 100,
  };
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
    // Sem gasto no período anterior não existe "x% a mais". Sem gasto no atual, o "100% a menos" seria falta de
    // lançamento, não economia. Nos dois casos a tela não mostra variação.
    variacaoDespesaPct:
      comparavel.anterior > 0 && comparavel.atual > 0
        ? ((comparavel.atual - comparavel.anterior) / comparavel.anterior) * 100
        : null,
    porCategoria,
    maiores: [...doMes].sort((a, b) => b.valor - a.valor).slice(0, 5),
  };
}

export interface MesTresBaldes {
  mes: number;
  ano: number;
  rotulo: string; // "out/26"
  receita: number;
  fixos: number;
  futuro: number;
  flex: number;
  totalDespesas: number;
  sobra: number;
  pctFixos: number;
  pctFuturo: number;
  pctFlex: number;
  taxaPoupancaPct: number;
}

// Retrospectiva dos 3 Baldes em N meses (padrão: 12 meses):
// Balde 1 (Fixos): despesas recorrentes ou moradia essencial
// Balde 2 (Futuro): projetos, investimentos e metas
// Balde 3 (Flexível): lazer, mercado flexível e dia a dia
export function historicoTresBaldesAnual(
  lancamentos: LinhaAnalise[],
  mes: number,
  ano: number,
  n = 12,
): {
  meses: MesTresBaldes[];
  mediaTaxaPoupanca: number;
  totalPoupadoAno: number;
  totalReceitaAno: number;
  totalDespesasAno: number;
} {
  const meses = mesesDaSerie(mes, ano, n);
  const somar = (a: number, b: number) => Math.round((a + b) * 100) / 100;

  const resultadoMeses: MesTresBaldes[] = meses.map((m) => {
    const prefixo = chave(m);
    const doMes = lancamentos.filter((l) => l.data.startsWith(prefixo));

    let receita = 0;
    let fixos = 0;
    let futuro = 0;
    let flex = 0;

    for (const l of doMes) {
      if (l.tipo === "Receita") {
        receita = somar(receita, l.valor);
      } else {
        const ehFuturo = !!l.projeto_id;
        const ehFixo = !ehFuturo && (!!l.recorrente_id || REGEX_MORADIA.test(l.descricao));

        if (ehFuturo) {
          futuro = somar(futuro, l.valor);
        } else if (ehFixo) {
          fixos = somar(fixos, l.valor);
        } else {
          flex = somar(flex, l.valor);
        }
      }
    }

    const totalDespesas = somar(fixos, somar(futuro, flex));
    const sobra = somar(receita, -totalDespesas);

    const baseCalculo = receita > 0 ? receita : totalDespesas;
    const pctFixos = baseCalculo > 0 ? Math.round((fixos / baseCalculo) * 1000) / 10 : 0;
    const pctFuturo = baseCalculo > 0 ? Math.round((futuro / baseCalculo) * 1000) / 10 : 0;
    const pctFlex = baseCalculo > 0 ? Math.round((flex / baseCalculo) * 1000) / 10 : 0;
    const taxaPoupancaPct = receita > 0 ? Math.round((sobra / receita) * 1000) / 10 : 0;

    const rotulos = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
    const rotulo = `${rotulos[m.mes - 1]}/${String(m.ano).slice(2)}`;

    return {
      mes: m.mes,
      ano: m.ano,
      rotulo,
      receita,
      fixos,
      futuro,
      flex,
      totalDespesas,
      sobra,
      pctFixos,
      pctFuturo,
      pctFlex,
      taxaPoupancaPct,
    };
  });

  const totalReceitaAno = resultadoMeses.reduce((acc, m) => somar(acc, m.receita), 0);
  const totalDespesasAno = resultadoMeses.reduce((acc, m) => somar(acc, m.totalDespesas), 0);

  // Poupança líquida só existe nos meses em que a receita foi lançada: subtrair despesas de meses sem receita
  // lançada inventa um prejuízo que não aconteceu.
  const mesesComReceita = resultadoMeses.filter((m) => m.receita > 0);
  const totalPoupadoAno = mesesComReceita.reduce((acc, m) => somar(acc, m.sobra), 0);
  const mediaTaxaPoupanca =
    mesesComReceita.length > 0
      ? Math.round(
          (mesesComReceita.reduce((acc, m) => acc + m.taxaPoupancaPct, 0) / mesesComReceita.length) * 10,
        ) / 10
      : 0;

  return {
    meses: resultadoMeses,
    mediaTaxaPoupanca,
    totalPoupadoAno,
    totalReceitaAno,
    totalDespesasAno,
  };
}
