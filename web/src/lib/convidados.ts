// Super-Módulo de Casamento (Convidados, RSVP e Orçamento por Convidado)
// e Reforma (Termômetro Físico × Financeiro e Distribuição Automática de Orçamento).

export type StatusConvidado = "pendente" | "confirmado" | "recusado";

export interface ConvidadoGrupo {
  id: string;
  group_name: string;
  side: string;
  adults: number;
  children: number;
  status: StatusConvidado;
  dietary_notes: string | null;
}

export interface ResumoConvidados {
  totalGrupos: number;
  totalPessoas: number;
  confirmadosPessoas: number;
  confirmadosAdultos: number;
  confirmadosCriancas: number;
  pendentesPessoas: number;
  recusadosPessoas: number;
  // Criança conta como 0,5 pagante de buffet (grupos não recusados: confirmados + pendentes).
  pagantesBuffetEquivalente: number;
  // Equivalente buffet apenas dos grupos já confirmados.
  pagantesConfirmadosEquivalente: number;
}

export function resumoConvidados(grupos: ConvidadoGrupo[]): ResumoConvidados {
  let totalPessoas = 0;
  let confirmadosPessoas = 0;
  let confirmadosAdultos = 0;
  let confirmadosCriancas = 0;
  let pendentesPessoas = 0;
  let recusadosPessoas = 0;
  let pagantesBuffetEquivalente = 0;
  let pagantesConfirmadosEquivalente = 0;

  for (const g of grupos) {
    const adultos = Math.max(0, Math.trunc(Number(g.adults) || 0));
    const criancas = Math.max(0, Math.trunc(Number(g.children) || 0));
    const pessoas = adultos + criancas;
    const equiv = adultos + criancas * 0.5;

    totalPessoas += pessoas;

    if (g.status === "confirmado") {
      confirmadosAdultos += adultos;
      confirmadosCriancas += criancas;
      confirmadosPessoas += pessoas;
      pagantesBuffetEquivalente += equiv;
      pagantesConfirmadosEquivalente += equiv;
    } else if (g.status === "recusado") {
      recusadosPessoas += pessoas;
    } else {
      pendentesPessoas += pessoas;
      pagantesBuffetEquivalente += equiv;
    }
  }

  return {
    totalGrupos: grupos.length,
    totalPessoas,
    confirmadosPessoas,
    confirmadosAdultos,
    confirmadosCriancas,
    pendentesPessoas,
    recusadosPessoas,
    pagantesBuffetEquivalente,
    pagantesConfirmadosEquivalente,
  };
}

// Custo médio por convidado equivalente em reais (centavos exatos).
export function custoPorConvidado(orcamentoTotal: number, pagantesEquivalentes: number): number {
  if (!Number.isFinite(orcamentoTotal) || orcamentoTotal <= 0) return 0;
  if (!Number.isFinite(pagantesEquivalentes) || pagantesEquivalentes <= 0) return 0;
  return Math.round((orcamentoTotal / pagantesEquivalentes) * 100) / 100;
}

function pesoDaEtapa(nome: string): number {
  const n = nome.toLowerCase();
  if (/espa[cç]o|buffet|recep[cç][aã]o|festa|gastronomia/.test(n)) return 40;
  if (/revestimento|piso|marcenaria|esquadria/.test(n)) return 25;
  if (/foto|v[ií]deo|m[uú]sica|traje|vestido|banda|dj/.test(n)) return 25;
  if (/decora[cç][aã]o|flores|convite|transporte|ilumina[cç][aã]o/.test(n)) return 20;
  if (/alvenaria|contrapiso|el[eé]trica|hidr[aá]ulica/.test(n)) return 14;
  if (/alian[cç]a|beleza|cabelo|maquiagem|planejamento|demoli[cç][aã]o|impermeabiliza[cç][aã]o|pintura|forro|gesso/.test(n)) {
    return 10;
  }
  if (/confirma[cç]|civil|cart[oó]rio|semana|depois|limpeza|entrega/.test(n)) return 5;
  return 10;
}

// Distribui proporcionalmente o orçamento entre as etapas zeradas (ou todas, se todas estiverem zeradas),
// fechando 100% dos centavos na última etapa distribuída.
export function sugerirDistribuicaoOrcamento<T extends { id: string; nome: string; orcado: number }>(
  orcamentoTotal: number,
  etapas: T[],
): T[] {
  if (!Number.isFinite(orcamentoTotal) || orcamentoTotal <= 0 || etapas.length === 0) {
    return etapas.map((e) => ({ ...e }));
  }

  const somaExistente = etapas.reduce((acc, e) => acc + (e.orcado > 0 ? e.orcado : 0), 0);
  const zeradas = etapas.filter((e) => !(e.orcado > 0));
  const alvos = zeradas.length > 0 ? zeradas : etapas;
  const restanteParaDistribuir = zeradas.length > 0 ? Math.max(0, orcamentoTotal - somaExistente) : orcamentoTotal;

  if (restanteParaDistribuir <= 0 || alvos.length === 0) {
    return etapas.map((e) => ({ ...e }));
  }

  const totalCentavos = Math.round(restanteParaDistribuir * 100);
  const pesos = alvos.map((e) => pesoDaEtapa(e.nome));
  const somaPesos = pesos.reduce((a, b) => a + b, 0);

  const atribuidoPorId = new Map<string, number>();
  let acumuladoCentavos = 0;

  for (let i = 0; i < alvos.length; i++) {
    const ehUltimo = i === alvos.length - 1;
    const centavos = ehUltimo
      ? totalCentavos - acumuladoCentavos
      : Math.round((totalCentavos * pesos[i]) / somaPesos);
    acumuladoCentavos += centavos;
    atribuidoPorId.set(alvos[i].id, centavos / 100);
  }

  return etapas.map((e) => {
    const novoOrcado = atribuidoPorId.get(e.id);
    return novoOrcado !== undefined ? { ...e, orcado: novoOrcado } : { ...e };
  });
}

export interface AnaliseFisicoFinanceiro {
  pctFisicoMedio: number;
  pctFinanceiroPago: number;
  descolamentoPct: number;
  alertaAdiantamento: boolean;
}

// Regra de ouro da reforma (VISAO_PRODUTO.md §3.2): alerta quando o % financeiro pago
// passa mais de 15 pontos percentuais à frente do avanço físico médio das etapas.
export function analisarFisicoFinanceiro(
  etapas: { pct_fisico: number; orcado: number }[],
  totalPago: number,
  orcamentoTotal: number,
): AnaliseFisicoFinanceiro {
  let pctFisicoMedio = 0;

  if (etapas.length > 0) {
    const somaOrcado = etapas.reduce((acc, e) => acc + (e.orcado > 0 ? e.orcado : 0), 0);
    if (somaOrcado > 0) {
      const ponderado = etapas.reduce(
        (acc, e) => acc + Math.min(100, Math.max(0, e.pct_fisico)) * (e.orcado > 0 ? e.orcado : 0),
        0,
      );
      pctFisicoMedio = Math.round(ponderado / somaOrcado);
    } else {
      const somaPct = etapas.reduce((acc, e) => acc + Math.min(100, Math.max(0, e.pct_fisico)), 0);
      pctFisicoMedio = Math.round(somaPct / etapas.length);
    }
  }

  const baseOrcamento =
    orcamentoTotal > 0
      ? orcamentoTotal
      : etapas.reduce((acc, e) => acc + (e.orcado > 0 ? e.orcado : 0), 0);

  const pctFinanceiroPago =
    baseOrcamento > 0 && totalPago > 0 ? Math.round((totalPago / baseOrcamento) * 100) : 0;

  const descolamentoPct = pctFinanceiroPago - pctFisicoMedio;
  const alertaAdiantamento = descolamentoPct > 15;

  return {
    pctFisicoMedio,
    pctFinanceiroPago,
    descolamentoPct,
    alertaAdiantamento,
  };
}
