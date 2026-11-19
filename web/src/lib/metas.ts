import { fmtBRL } from "./format";

export type AporteSugerido =
  | { tipo: "concluida" }
  | { tipo: "sem_prazo" }
  | { tipo: "vencida"; falta: number }
  | { tipo: "aporte"; meses: number; aporte: number };

// Quanto guardar por mês para chegar na meta: o que falta dividido pelos meses até o prazo, contando
// o mês de hoje e o mês do prazo (de outubro a dezembro são 3 aportes). O arredondamento é para CIMA
// em centavos, para o total dos aportes nunca ficar abaixo do que falta.
export function aporteSugerido(
  valorAlvo: number,
  valorAtual: number,
  dataAlvo: string | null,
  hoje: string,
): AporteSugerido {
  // Em centavos inteiros: 1150,70 × 100 dá 115070,00000000001 em ponto flutuante, e o "para cima" somava 1 centavo.
  const faltaC = Math.max(Math.round(valorAlvo * 100) - Math.round(valorAtual * 100), 0);
  if (faltaC === 0) return { tipo: "concluida" };
  if (!dataAlvo) return { tipo: "sem_prazo" };
  if (dataAlvo < hoje) return { tipo: "vencida", falta: faltaC / 100 };

  const [anoH, mesH] = hoje.split("-").map(Number);
  const [anoA, mesA] = dataAlvo.split("-").map(Number);
  const meses = (anoA - anoH) * 12 + (mesA - mesH) + 1;
  return { tipo: "aporte", meses, aporte: Math.ceil(faltaC / meses) / 100 };
}

// Frase pronta para a tela.
export function textoAporte(a: AporteSugerido): string {
  switch (a.tipo) {
    case "concluida":
      return "Meta batida.";
    case "sem_prazo":
      return "Defina uma data alvo para ver quanto guardar por mês.";
    case "vencida":
      return `Prazo vencido: ainda faltam ${fmtBRL(a.falta)}.`;
    case "aporte":
      return `Guarde ${fmtBRL(a.aporte)} por mês, por ${a.meses} ${a.meses === 1 ? "mês" : "meses"}.`;
  }
}
