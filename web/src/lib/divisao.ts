// A divisão da casa (R12): quem pagou as despesas do casal, a parte combinada de cada um e o saldo que os
// acertos zeram. Função pura: a página consulta o banco e só passa as linhas. Tudo em centavos inteiros; a parte
// de cada um sai pelo maior resto, então as partes fecham o total sem sobrar nem faltar centavo.

export interface MembroDivisao {
  id: string;
  nome: string;
  partePct: number | null;
}

export interface DespesaDivisao {
  id: string;
  data: string;
  descricao: string;
  valor: number;
  categoria_id: string | null;
  pago_por: string | null;
  resp_type: string;
  tipo: string;
  status_pagamento: string;
}

export interface AcertoDivisao {
  id: string;
  de_membro: string;
  para_membro: string;
  valor: number;
  data: string;
}

export interface ResultadoDivisao {
  regra: "iguais" | "combinada";
  partes: Record<string, number>; // membroId → % efetivo usado (soma 100)
  total: number; // despesas da casa pagas no mês, com pagador
  porMembro: { id: string; nome: string; pagou: number; parte: number; diferenca: number }[]; // diferenca = pagou − parte
  porCategoria: { categoria_id: string | null; total: number; porMembro: Record<string, number> }[]; // maior primeiro
  semPagador: { quantidade: number; total: number; ids: string[] }; // do mês
  acertosDoMes: AcertoDivisao[];
  saldo: Record<string, number>; // acumulado até o fim do mês: Σ(pagou − parte) + acertos dados − acertos recebidos
  sugestao: { de: string; para: string; valor: number } | null;
  sugestoes?: { de: string; para: string; valor: number }[];
  equilibrado: boolean; // saldo de todos = 0
}

const centavos = (reais: number) => Math.round(reais * 100);
// "+ 0" troca -0 por 0: nunca "R$ -0,00".
const emReais = (c: number) => c / 100 + 0;
const somar = (valores: number[]) => valores.reduce((s, v) => s + v, 0);

// Reparte `total` centavos na proporção dos pesos: cada um fica com o piso e os centavos que sobram vão para os
// maiores restos (empate: a ordem dos membros, que o sort estável mantém).
export function repartir(total: number, pesos: number[]): number[] {
  const somaPesos = somar(pesos);
  const partes = pesos.map((p) => Math.floor((total * p) / somaPesos));
  pesos
    .map((p, i) => ({ i, resto: total * p - partes[i] * somaPesos }))
    .sort((a, b) => b.resto - a.resto)
    .slice(0, total - somar(partes))
    .forEach(({ i }) => partes[i]++);
  return partes;
}

// Combinada só quando todos têm parte e ela soma 100; qualquer outra coisa vira partes iguais, para a conta
// nunca sair de uma regra pela metade. Parte em centésimos de ponto: 33,33% → 3333.
function regraDasPartes(membros: Pick<MembroDivisao, "partePct">[]) {
  const pontos = membros.map((m) => Math.round((m.partePct ?? 0) * 100));
  const combinada = membros.every((m) => m.partePct != null) && somar(pontos) === 10000;
  return { pontos, combinada };
}

// A parte de um membro (0 a 1) pela mesma regra da Divisão. A Sobra do Início usa esta fração para contar, do que é da
// família, só a parte de quem olha.
export function fracaoDaParte(membros: Pick<MembroDivisao, "id" | "partePct">[], membroId: string): number {
  if (membros.length === 0) return 1;
  const { pontos, combinada } = regraDasPartes(membros);
  if (!combinada) return 1 / membros.length;
  const i = membros.findIndex((m) => m.id === membroId);
  return i < 0 ? 0 : pontos[i] / 10000;
}

export function calcularDivisao({
  membros,
  despesas,
  acertos,
  nivel1PorCategoria,
  inicio,
  fimExclusivo,
}: {
  membros: MembroDivisao[];
  despesas: DespesaDivisao[]; // do mês E anteriores (o acumulado usa as anteriores); a função filtra
  acertos: AcertoDivisao[];
  nivel1PorCategoria: Map<string, string>; // categoria_id → nivel1 (para excluir "Investimento")
  inicio: string; // "AAAA-MM-01" (inclusivo)
  fimExclusivo: string; // 1º dia do mês seguinte
}): ResultadoDivisao {
  const posicao = new Map(membros.map((m, i) => [m.id, i]));
  const zeros = () => membros.map(() => 0);
  const porId = (valores: number[]) => Object.fromEntries(membros.map((m, i) => [m.id, valores[i]]));

  const { pontos, combinada } = regraDasPartes(membros);
  const pesos = combinada ? pontos : membros.map(() => 1);
  const pontosEfetivos = combinada ? pontos : repartir(10000, pesos);

  const pagouMes = zeros();
  const pagouAcumulado = zeros();
  const categorias = new Map<string | null, number[]>(); // categoria → centavos pagos por membro, no mês
  const semPagador: DespesaDivisao[] = [];
  for (const d of despesas) {
    // Só despesa já paga, da casa (nunca conta pessoal), até o fim do mês. Aporte em investimento não é gasto.
    if (d.resp_type !== "casal" || d.tipo !== "Despesa" || d.status_pagamento !== "Pago") continue;
    if (d.data >= fimExclusivo) continue;
    if (d.categoria_id != null && nivel1PorCategoria.get(d.categoria_id) === "Investimento") continue;
    const doMes = d.data >= inicio;
    const i = d.pago_por == null ? undefined : posicao.get(d.pago_por);
    // Sem pagador (lançamento antigo ou de quem saiu): fica fora e a tela pede para preencher; nunca se atribui
    // a alguém que talvez não tenha pago.
    if (i === undefined) {
      if (doMes) semPagador.push(d);
      continue;
    }
    const c = centavos(d.valor);
    pagouAcumulado[i] += c;
    if (!doMes) continue;
    pagouMes[i] += c;
    const linha = categorias.get(d.categoria_id) ?? zeros();
    linha[i] += c;
    categorias.set(d.categoria_id, linha);
  }

  // A parte vale sobre o total acumulado (mudar o percentual refaz todo o saldo); Σ saldos = 0 sempre.
  const parteAcumulada = repartir(somar(pagouAcumulado), pesos);
  const saldo = pagouAcumulado.map((p, i) => p - parteAcumulada[i]);
  const acertosDoMes: AcertoDivisao[] = [];
  for (const a of acertos) {
    const de = posicao.get(a.de_membro);
    const para = posicao.get(a.para_membro);
    if (a.data >= fimExclusivo || de === undefined || para === undefined) continue;
    // Quem passou o dinheiro conta como quem pagou a mais; quem recebeu, a menos.
    saldo[de] += centavos(a.valor);
    saldo[para] -= centavos(a.valor);
    if (a.data >= inicio) acertosDoMes.push(a);
  }

  // Com duas pessoas o acerto é um só. Com três ou mais há vários jeitos de zerar: a tela mostra os saldos.
  let sugestao: ResultadoDivisao["sugestao"] = null;
  if (membros.length === 2 && saldo[0] !== 0) {
    const [deve, recebe] = saldo[0] < 0 ? [0, 1] : [1, 0];
    sugestao = { de: membros[deve].id, para: membros[recebe].id, valor: emReais(-saldo[deve]) };
  }

  const totalMes = somar(pagouMes);
  const parteMes = repartir(totalMes, pesos);
  return {
    regra: combinada ? "combinada" : "iguais",
    partes: porId(pontosEfetivos.map((p) => p / 100)),
    total: emReais(totalMes),
    porMembro: membros.map((m, i) => ({
      id: m.id,
      nome: m.nome,
      pagou: emReais(pagouMes[i]),
      parte: emReais(parteMes[i]),
      diferenca: emReais(pagouMes[i] - parteMes[i]),
    })),
    porCategoria: [...categorias]
      .sort(([, a], [, b]) => somar(b) - somar(a))
      .map(([categoria_id, linha]) => ({
        categoria_id,
        total: emReais(somar(linha)),
        porMembro: porId(linha.map(emReais)),
      })),
    semPagador: {
      quantidade: semPagador.length,
      total: emReais(somar(semPagador.map((d) => centavos(d.valor)))),
      ids: semPagador.map((d) => d.id),
    },
    acertosDoMes,
    saldo: porId(saldo.map(emReais)),
    sugestao,
    equilibrado: saldo.every((s) => s === 0),
  };
}

// Algoritmo guloso de mínimo de transferências (para casal, trisal ou N membros): casa quem mais deve com quem
// mais tem a receber até zerar os saldos em no máximo N-1 transferências.
export function sugerirAcertosGrupo(
  membros: { id: string }[],
  saldoPorId: Record<string, number>,
): { de: string; para: string; valor: number }[] {
  const devedores = membros
    .map((m) => ({ id: m.id, c: centavos(-(saldoPorId[m.id] ?? 0)) }))
    .filter((x) => x.c > 0)
    .sort((a, b) => b.c - a.c);
  const credores = membros
    .map((m) => ({ id: m.id, c: centavos(saldoPorId[m.id] ?? 0) }))
    .filter((x) => x.c > 0)
    .sort((a, b) => b.c - a.c);

  const acertos: { de: string; para: string; valor: number }[] = [];
  let i = 0;
  let j = 0;
  while (i < devedores.length && j < credores.length) {
    const v = Math.min(devedores[i].c, credores[j].c);
    if (v > 0) {
      acertos.push({ de: devedores[i].id, para: credores[j].id, valor: emReais(v) });
    }
    devedores[i].c -= v;
    credores[j].c -= v;
    if (devedores[i].c === 0) i++;
    if (credores[j].c === 0) j++;
  }
  return acertos;
}

const CATEGORIA_LAZER_PRIVADO = /restaurante|bar\b|lazer|roupa|presente|pessoal|amigo|ifood|delivery|balada|cinema|jogo/i;

// Gastos individuais (só seus) do mês em categorias estruturais onde a casa também tem gasto (ex.: água, luz,
// condomínio): o "De quem é" que abre em "eu" e foi esquecido some da divisão sem aviso. Exclui categorias de
// lazer/restaurante quando `nomePorCategoria` é informado, pois jantar com amigos não entra no rateio da casa.
export function gastosSeusComCaraDeCasal(
  seus: { categoria_id: string | null; valor: number }[],
  categoriasDaCasa: Set<string>,
  nomePorCategoria?: Map<string, string>,
): { qtd: number; total: number } {
  const alvo = seus.filter((l) => {
    if (l.categoria_id === null || !categoriasDaCasa.has(l.categoria_id)) return false;
    if (nomePorCategoria) {
      const nome = nomePorCategoria.get(l.categoria_id) ?? "";
      if (CATEGORIA_LAZER_PRIVADO.test(nome)) return false;
    }
    return true;
  });
  const centavos = alvo.reduce((soma, l) => soma + Math.round(l.valor * 100), 0);
  return { qtd: alvo.length, total: centavos / 100 };
}
