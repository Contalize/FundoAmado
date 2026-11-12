/**
 * Super-Módulo de Viagem & Lua de Mel (FundoAmado)
 * Planejamento financeiro de viagens nacionais e internacionais:
 * - Estimativa orçamentária por categorias essenciais + reserva recomendada (10%).
 * - Comparativo de Câmbio & Impostos: Cartão Tradicional (IOF 4,38%) vs Conta Global (IOF 1,1%) vs Espécie.
 * - Rateio inteligente entre viajantes (despesas compartilhadas vs individuais).
 */

export type ModalidadeCambio =
  | "cartao_credito_tradicional"
  | "conta_global_debito"
  | "dinheiro_especie";

export interface ModalidadeCambioInfo {
  id: ModalidadeCambio;
  nome: string;
  descricao: string;
  iofPadraoPct: number;
  spreadPadraoPct: number;
}

export const MODALIDADES_CAMBIO: Record<ModalidadeCambio, ModalidadeCambioInfo> = {
  cartao_credito_tradicional: {
    id: "cartao_credito_tradicional",
    nome: "Cartão de Crédito Nacional no Exterior",
    descricao: "IOF alto (4,38%) e spread bancário elevado (em média 4% a 6%).",
    iofPadraoPct: 4.38,
    spreadPadraoPct: 5.0,
  },
  conta_global_debito: {
    id: "conta_global_debito",
    nome: "Conta Global / Cartão de Débito Internacional (Wise, Nomad, etc.)",
    descricao: "IOF de remessa para mesma titularidade (1,1%) e spread reduzido (1,5% a 2%).",
    iofPadraoPct: 1.1,
    spreadPadraoPct: 1.8,
  },
  dinheiro_especie: {
    id: "dinheiro_especie",
    nome: "Papel Moeda em Espécie",
    descricao: "IOF de 1,1%, porém com spread de balcão de casa de câmbio mais alto.",
    iofPadraoPct: 1.1,
    spreadPadraoPct: 3.5,
  },
};

export interface ParamsCalculoCambio {
  moedaEstrangeira: number;
  taxaComercial: number;
  modalidade: ModalidadeCambio;
  spreadCustomizadoPct?: number;
  iofCustomizadoPct?: number;
}

export interface ResultadoCambio {
  modalidade: ModalidadeCambio;
  nome: string;
  moedaEstrangeira: number;
  taxaComercial: number;
  spreadPct: number;
  taxaComSpread: number;
  iofPct: number;
  valorBaseReais: number;
  valorIofReais: number;
  totalReais: number;
  taxaEfetiva: number; // Custo efetivo por 1 unidade de moeda estrangeira
}

/**
 * Calcula o custo efetivo em Reais de uma despesa em moeda estrangeira
 * considerando spread cambial e IOF incidente.
 */
export function calcularCustoCambio(params: ParamsCalculoCambio): ResultadoCambio {
  const info = MODALIDADES_CAMBIO[params.modalidade];
  const spreadPct = params.spreadCustomizadoPct ?? info.spreadPadraoPct;
  const iofPct = params.iofCustomizadoPct ?? info.iofPadraoPct;

  const taxaComSpread = params.taxaComercial * (1 + spreadPct / 100);
  const valorBaseCentavos = Math.round(params.moedaEstrangeira * taxaComSpread * 100);
  const valorIofCentavos = Math.round(valorBaseCentavos * (iofPct / 100));
  const totalCentavos = valorBaseCentavos + valorIofCentavos;

  const totalReais = totalCentavos / 100;
  const taxaEfetiva = params.moedaEstrangeira > 0 ? totalReais / params.moedaEstrangeira : 0;

  return {
    modalidade: params.modalidade,
    nome: info.nome,
    moedaEstrangeira: params.moedaEstrangeira,
    taxaComercial: params.taxaComercial,
    spreadPct,
    taxaComSpread: Math.round(taxaComSpread * 10000) / 10000,
    iofPct,
    valorBaseReais: valorBaseCentavos / 100,
    valorIofReais: valorIofCentavos / 100,
    totalReais,
    taxaEfetiva: Math.round(taxaEfetiva * 10000) / 10000,
  };
}

/**
 * Compara todas as 3 modalidades para demonstrar a economia real
 * entre usar Conta Global vs Cartão de Crédito Tradicional vs Espécie.
 */
export function compararModalidadesCambio(
  moedaEstrangeira: number,
  taxaComercial: number,
): {
  resultados: ResultadoCambio[];
  economiaVsCartaoCredito: number; // Reais economizados usando conta global
  pctEconomia: number;
} {
  const modalidades: ModalidadeCambio[] = [
    "cartao_credito_tradicional",
    "conta_global_debito",
    "dinheiro_especie",
  ];

  const resultados = modalidades.map((mod) =>
    calcularCustoCambio({ moedaEstrangeira, taxaComercial, modalidade: mod }),
  );

  const cartao = resultados.find((r) => r.modalidade === "cartao_credito_tradicional")!;
  const global = resultados.find((r) => r.modalidade === "conta_global_debito")!;

  const economiaVsCartaoCredito = Math.max(0, Math.round((cartao.totalReais - global.totalReais) * 100) / 100);
  const pctEconomia =
    cartao.totalReais > 0
      ? Math.round((economiaVsCartaoCredito / cartao.totalReais) * 1000) / 10
      : 0;

  return {
    resultados,
    economiaVsCartaoCredito,
    pctEconomia,
  };
}

export type CategoriaViagem =
  | "passagens"
  | "hospedagem"
  | "transporte"
  | "alimentacao"
  | "passeios"
  | "seguro_saude"
  | "compras"
  | "reserva_contingencia";

export interface ItemOrcamentoViagem {
  categoria: CategoriaViagem;
  descricao: string;
  valorReais: number;
  compartilhado: boolean; // se true, divide entre todos; se false, individual
}

export interface ResumoOrcamentoViagem {
  dias: number;
  numeroViajantes: number;
  totalGeral: number;
  totalCompartilhado: number;
  totalIndividual: number;
  custoMedioPorPessoa: number;
  custoMedioPorDia: number;
  custoPorPessoaPorDia: number;
  reservaSugerida10Pct: number;
  totaisPorCategoria: Record<CategoriaViagem, number>;
}

export const CATEGORIAS_VIAGEM: Record<CategoriaViagem, { nome: string; icone: string }> = {
  passagens: { nome: "Passagens & Voos", icone: "✈️" },
  hospedagem: { nome: "Hospedagem & Hotéis", icone: "🏨" },
  transporte: { nome: "Transporte Local & Aluguel", icone: "🚗" },
  alimentacao: { nome: "Alimentação & Restaurantes", icone: "🍽️" },
  passeios: { nome: "Passeios & Ingressos", icone: "🎟️" },
  seguro_saude: { nome: "Seguro Viagem & Saúde", icone: "🏥" },
  compras: { nome: "Compras & Lembranças", icone: "🛍️" },
  reserva_contingencia: { nome: "Reserva de Emergência (10%)", icone: "🛡️" },
};

/**
 * Consolida o orçamento da viagem por categorias, despesas compartilhadas vs individuais,
 * e custo por pessoa por dia.
 */
export function consolidarOrcamentoViagem(
  itens: ItemOrcamentoViagem[],
  dias: number,
  numeroViajantes: number,
): ResumoOrcamentoViagem {
  const nViajantes = Math.max(1, numeroViajantes);
  const nDias = Math.max(1, dias);

  const totaisPorCat: Record<CategoriaViagem, number> = {
    passagens: 0,
    hospedagem: 0,
    transporte: 0,
    alimentacao: 0,
    passeios: 0,
    seguro_saude: 0,
    compras: 0,
    reserva_contingencia: 0,
  };

  let totalCompartilhadoCentavos = 0;
  let totalIndividualCentavos = 0;

  for (const item of itens) {
    const centavos = Math.round(item.valorReais * 100);
    totaisPorCat[item.categoria] = (totaisPorCat[item.categoria] || 0) + item.valorReais;
    if (item.compartilhado) {
      totalCompartilhadoCentavos += centavos;
    } else {
      totalIndividualCentavos += centavos;
    }
  }

  const totalGeralCentavos = totalCompartilhadoCentavos + totalIndividualCentavos;
  const reservaSugeridaCentavos = Math.round(totalGeralCentavos * 0.1);

  const totalGeral = totalGeralCentavos / 100;
  const totalCompartilhado = totalCompartilhadoCentavos / 100;
  const totalIndividual = totalIndividualCentavos / 100;

  const custoMedioPorPessoa = Math.round((totalGeral / nViajantes) * 100) / 100;
  const custoMedioPorDia = Math.round((totalGeral / nDias) * 100) / 100;
  const custoPorPessoaPorDia = Math.round((custoMedioPorPessoa / nDias) * 100) / 100;

  return {
    dias: nDias,
    numeroViajantes: nViajantes,
    totalGeral,
    totalCompartilhado,
    totalIndividual,
    custoMedioPorPessoa,
    custoMedioPorDia,
    custoPorPessoaPorDia,
    reservaSugerida10Pct: reservaSugeridaCentavos / 100,
    totaisPorCategoria: totaisPorCat,
  };
}
