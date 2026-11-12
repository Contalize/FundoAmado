// Motor de Cálculo Financeiro para Aquisição de Imóvel e Financiamento
// Cobre amortização SAC vs. PRICE, Custos Cartoriais/ITBI (Lei 6.015/73 art. 290)
// e Análise Prudencial de Comprometimento de Renda Familiar (Teto de 30% da Lei SFH).

export interface ParamsFinanciamento {
  valorImovel: number;
  entrada: number;
  prazoMeses: number;
  taxaJurosAnualPct: number;
}

export interface ResultadoSAC {
  primeiraParcela: number;
  ultimaParcela: number;
  amortizacaoMensal: number;
  totalPago: number;
  totalJuros: number;
}

export interface ResultadoPRICE {
  parcelaFixa: number;
  totalPago: number;
  totalJuros: number;
}

export interface ResultadoFinanciamento {
  valorImovel: number;
  entrada: number;
  valorFinanciado: number;
  prazoMeses: number;
  taxaMensalEfetivaPct: number;
  sac: ResultadoSAC;
  price: ResultadoPRICE;
}

export interface ParamsCustosDocumentacao {
  valorImovel: number;
  itbiPct?: number; // Padrão 3%
  escrituraRegistroPct?: number; // Padrão 1.5%
  taxaAvaliacaoBancaria?: number; // Padrão R$ 3.500
  primeiroImovelDesconto50?: boolean; // Art. 290 da Lei 6.015/73
  reservaMudancaReformaPct?: number; // Ex.: 3% a 5%
}

export interface ResultadoCustosDocumentacao {
  itbi: number;
  escrituraRegistro: number;
  descontoPrimeiroImovel: number;
  taxaAvaliacao: number;
  reservaMudanca: number;
  totalDocumentacao: number;
  totalComReserva: number;
}

export interface AnaliseRenda {
  parcela: number;
  rendaFamiliar: number;
  pctComprometimento: number;
  limiteRecomendado: number;
  aprovadoBancario: boolean;
  alerta: string | null;
}

export interface CenarioCompletoImovel {
  valorImovel: number;
  entradaPlanejada: number;
  valorFinanciado: number;
  documentacao: ResultadoCustosDocumentacao;
  desembolsoInicialTotal: number; // entrada + documentação + reserva
  financiamento: ResultadoFinanciamento;
  comprometimentoSac: AnaliseRenda;
  comprometimentoPrice: AnaliseRenda;
}

const arredondar = (v: number) => Math.round(v * 100) / 100 + 0;

// Taxa mensal equivalente a partir da taxa anual: (1 + i_ano)^(1/12) - 1
export function taxaMensalEquivalente(taxaAnualPct: number): number {
  if (taxaAnualPct <= 0) return 0;
  const iAno = taxaAnualPct / 100;
  return Math.pow(1 + iAno, 1 / 12) - 1;
}

export function calcularFinanciamentoImovel(params: ParamsFinanciamento): ResultadoFinanciamento {
  const valorImovel = arredondar(Math.max(0, params.valorImovel));
  const entrada = arredondar(Math.min(valorImovel, Math.max(0, params.entrada)));
  const valorFinanciado = arredondar(valorImovel - entrada);
  const n = Math.max(1, Math.floor(params.prazoMeses));
  const i = taxaMensalEquivalente(params.taxaJurosAnualPct);
  const taxaMensalEfetivaPct = arredondar(i * 100);

  if (valorFinanciado <= 0) {
    const zerado = { primeiraParcela: 0, ultimaParcela: 0, amortizacaoMensal: 0, totalPago: 0, totalJuros: 0 };
    return {
      valorImovel,
      entrada,
      valorFinanciado: 0,
      prazoMeses: n,
      taxaMensalEfetivaPct,
      sac: zerado,
      price: { parcelaFixa: 0, totalPago: 0, totalJuros: 0 },
    };
  }

  // 1. Sistema de Amortização Constante (SAC)
  const amortizacaoMensal = arredondar(valorFinanciado / n);
  const primeiraParcela = arredondar(amortizacaoMensal + valorFinanciado * i);
  const ultimaParcela = arredondar(amortizacaoMensal + amortizacaoMensal * i);
  // Total de juros na SAC é a soma de uma P.A. decrescente: i * A * (n + 1) * n / 2
  const totalJurosSac = arredondar((i * valorFinanciado * (n + 1)) / 2);
  const totalPagoSac = arredondar(valorFinanciado + totalJurosSac);

  // 2. Sistema PRICE (Tabela Price)
  // PMT = PV * [i * (1 + i)^n] / [(1 + i)^n - 1]
  let parcelaFixa = 0;
  if (i > 0) {
    const fator = Math.pow(1 + i, n);
    parcelaFixa = arredondar((valorFinanciado * (i * fator)) / (fator - 1));
  } else {
    parcelaFixa = arredondar(valorFinanciado / n);
  }
  const totalPagoPrice = arredondar(parcelaFixa * n);
  const totalJurosPrice = arredondar(totalPagoPrice - valorFinanciado);

  return {
    valorImovel,
    entrada,
    valorFinanciado,
    prazoMeses: n,
    taxaMensalEfetivaPct,
    sac: {
      primeiraParcela,
      ultimaParcela,
      amortizacaoMensal,
      totalPago: totalPagoSac,
      totalJuros: totalJurosSac,
    },
    price: {
      parcelaFixa,
      totalPago: totalPagoPrice,
      totalJuros: totalJurosPrice,
    },
  };
}

export function calcularCustosDocumentacaoImovel(params: ParamsCustosDocumentacao): ResultadoCustosDocumentacao {
  const valor = Math.max(0, params.valorImovel);
  const itbiPct = params.itbiPct ?? 3.0;
  const escRegPct = params.escrituraRegistroPct ?? 1.5;
  const taxaAval = params.taxaAvaliacaoBancaria ?? 3500;
  const reservaPct = params.reservaMudancaReformaPct ?? 0;

  const itbi = arredondar((valor * itbiPct) / 100);
  const escRegBase = (valor * escRegPct) / 100;
  const descontoPrimeiroImovel = params.primeiroImovelDesconto50 ? arredondar(escRegBase * 0.5) : 0;
  const escrituraRegistro = arredondar(escRegBase - descontoPrimeiroImovel);
  const taxaAvaliacao = arredondar(taxaAval);
  const reservaMudanca = arredondar((valor * reservaPct) / 100);

  const totalDocumentacao = arredondar(itbi + escrituraRegistro + taxaAvaliacao);
  const totalComReserva = arredondar(totalDocumentacao + reservaMudanca);

  return {
    itbi,
    escrituraRegistro,
    descontoPrimeiroImovel,
    taxaAvaliacao,
    reservaMudanca,
    totalDocumentacao,
    totalComReserva,
  };
}

export function analisarComprometimentoRenda(parcela: number, rendaFamiliar: number): AnaliseRenda {
  const p = Math.max(0, parcela);
  const r = Math.max(0, rendaFamiliar);
  const pctComprometimento = r > 0 ? arredondar((p / r) * 100) : 0;
  const limiteRecomendado = 30; // Limite padrão de 30% das instituições financeiras no Brasil
  const aprovadoBancario = r > 0 && pctComprometimento <= limiteRecomendado;

  let alerta: string | null = null;
  if (r <= 0) {
    alerta = "Informe a renda bruta familiar para calcular o limite bancário.";
  } else if (!aprovadoBancario) {
    alerta = `A parcela de R$ ${p.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} compromete ${pctComprometimento}% da renda, o que ultrapassa o limite prudencial de 30% aceito pelos bancos.`;
  }

  return {
    parcela: p,
    rendaFamiliar: r,
    pctComprometimento,
    limiteRecomendado,
    aprovadoBancario,
    alerta,
  };
}

export function simularCenarioCompletoImovel(params: {
  valorImovel: number;
  entradaPlanejada: number;
  prazoMeses: number;
  taxaJurosAnualPct: number;
  rendaFamiliar: number;
  itbiPct?: number;
  escrituraRegistroPct?: number;
  taxaAvaliacaoBancaria?: number;
  primeiroImovelDesconto50?: boolean;
  reservaMudancaPct?: number;
}): CenarioCompletoImovel {
  const financiamento = calcularFinanciamentoImovel({
    valorImovel: params.valorImovel,
    entrada: params.entradaPlanejada,
    prazoMeses: params.prazoMeses,
    taxaJurosAnualPct: params.taxaJurosAnualPct,
  });

  const documentacao = calcularCustosDocumentacaoImovel({
    valorImovel: params.valorImovel,
    itbiPct: params.itbiPct,
    escrituraRegistroPct: params.escrituraRegistroPct,
    taxaAvaliacaoBancaria: params.taxaAvaliacaoBancaria,
    primeiroImovelDesconto50: params.primeiroImovelDesconto50,
    reservaMudancaReformaPct: params.reservaMudancaPct,
  });

  const desembolsoInicialTotal = arredondar(params.entradaPlanejada + documentacao.totalComReserva);

  const comprometimentoSac = analisarComprometimentoRenda(
    financiamento.sac.primeiraParcela,
    params.rendaFamiliar,
  );
  const comprometimentoPrice = analisarComprometimentoRenda(
    financiamento.price.parcelaFixa,
    params.rendaFamiliar,
  );

  return {
    valorImovel: params.valorImovel,
    entradaPlanejada: params.entradaPlanejada,
    valorFinanciado: financiamento.valorFinanciado,
    documentacao,
    desembolsoInicialTotal,
    financiamento,
    comprometimentoSac,
    comprometimentoPrice,
  };
}
