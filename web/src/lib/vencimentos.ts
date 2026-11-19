interface Pendencia {
  data_pagamento: string | null;
  valor: number;
}

// Separa o que está em atraso (de QUALQUER mês) do que ainda vai vencer no mês que se está vendo.
// `vencimentos`: tudo "A Pagar" com vencimento até daqui a 7 dias, de qualquer mês.
// `aPagarDoMes`: "A Pagar" cuja competência cai no mês visto. As duas listas se sobrepõem, então
// quem já está atrasado só entra na conta do atraso: nada é somado duas vezes.
export function separarPendencias(vencimentos: Pendencia[], aPagarDoMes: Pendencia[], hoje: string) {
  const atrasada = (l: Pendencia) => l.data_pagamento !== null && l.data_pagamento < hoje;
  // Em centavos inteiros: 0,10 + 0,20 não pode virar 0,30000000000000004.
  const somar = (lista: Pendencia[]) => ({
    total: lista.reduce((s, l) => s + Math.round(l.valor * 100), 0) / 100,
    qtd: lista.length,
  });
  return {
    atrasadas: somar(vencimentos.filter(atrasada)),
    aVencer: somar(aPagarDoMes.filter((l) => !atrasada(l))),
  };
}
