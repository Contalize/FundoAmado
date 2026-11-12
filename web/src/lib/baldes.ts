import type { AporteSugerido } from "./metas";

export interface ParamsTresBaldes {
  rendaMes: number;
  fixosMes: number;
  provisoesMes: number;
  aportesMetasMes: number;
  variavelRealizadoMes: number;
  diasRestantes: number;
}

export interface ResultadoTresBaldes {
  rendaMes: number;
  fixosMes: number;
  provisoesMes: number;
  aportesMetasMes: number;
  futuroMes: number;
  flexTotal: number;
  variavelRealizadoMes: number;
  flexRestante: number;
  flexPorDia: number;
  flexPorSemana: number;
  pctFixos: number;
  pctFuturo: number;
  pctFlex: number;
  temSobraParaMeta: boolean;
}

export interface MarcoMeta {
  percentual: 25 | 50 | 75 | 100;
  atingido: boolean;
  proximo: boolean;
}

export function arredondar(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.round(valor * 100) / 100 + 0;
}

// Motor "O Mês em 3 Baldes" (Fixos / Futuro / Flex Livre) + "A Sobra Vira Meta" (R1/R11).
export function calcularTresBaldes(params: ParamsTresBaldes): ResultadoTresBaldes {
  const rendaMes = arredondar(Math.max(0, params.rendaMes));
  const fixosMes = arredondar(Math.max(0, params.fixosMes));
  const provisoesMes = arredondar(Math.max(0, params.provisoesMes));
  const aportesMetasMes = arredondar(Math.max(0, params.aportesMetasMes));
  const variavelRealizadoMes = arredondar(Math.max(0, params.variavelRealizadoMes));
  const diasRestantes = Math.max(0, Math.floor(params.diasRestantes));

  const futuroMes = arredondar(provisoesMes + aportesMetasMes);
  const flexTotal = arredondar(Math.max(0, rendaMes - fixosMes - futuroMes));
  const flexRestante = arredondar(flexTotal - variavelRealizadoMes);
  const flexPorDia =
    diasRestantes > 0 && flexRestante > 0 ? arredondar(flexRestante / diasRestantes) : 0;
  const flexPorSemana = arredondar(flexPorDia * 7);

  const pctFixos = rendaMes > 0 ? arredondar((fixosMes / rendaMes) * 100) : 0;
  const pctFuturo = rendaMes > 0 ? arredondar((futuroMes / rendaMes) * 100) : 0;
  const pctFlex = rendaMes > 0 ? arredondar((flexTotal / rendaMes) * 100) : 0;

  return {
    rendaMes,
    fixosMes,
    provisoesMes,
    aportesMetasMes,
    futuroMes,
    flexTotal,
    variavelRealizadoMes,
    flexRestante,
    flexPorDia,
    flexPorSemana,
    pctFixos,
    pctFuturo,
    pctFlex,
    temSobraParaMeta: flexRestante > 0,
  };
}

// Quantos dias restam no mês consultado (contando hoje quando for o mês atual).
export function diasRestantesNoMes(mes: number, ano: number, hojeIso: string): number {
  const [anoH, mesH, diaH] = hojeIso.split("-").map(Number);
  const totalDiasMes = new Date(ano, mes, 0).getDate();
  if (ano < anoH || (ano === anoH && mes < mesH)) return 0;
  if (ano > anoH || (ano === anoH && mes > mesH)) return totalDiasMes;
  return Math.max(1, totalDiasMes - diaH + 1);
}

// Valor do botão de 1 toque "Guardar aporte do mês" (aporteSugerido ou R$ 100 se sem prazo).
export function valorAporteDoMes(
  aporte: AporteSugerido,
  valorAlvo: number,
  valorAtual: number,
): number {
  const falta = arredondar(Math.max(0, valorAlvo - valorAtual));
  if (falta <= 0 || aporte.tipo === "concluida") return 0;
  if (aporte.tipo === "aporte") return arredondar(Math.min(falta, aporte.aporte));
  if (aporte.tipo === "vencida") return arredondar(Math.min(falta, aporte.falta));
  return arredondar(Math.min(falta, 100));
}

// Marcos visuais de conquista (25% · 50% · 75% · 100% — Gradiente de Meta Ψ7 + Pico-Fim L11).
export function marcosDeMeta(pct: number): MarcoMeta[] {
  const marcos: (25 | 50 | 75 | 100)[] = [25, 50, 75, 100];
  let proximoMarcado = false;
  return marcos.map((m) => {
    const atingido = pct >= m;
    const proximo = !atingido && !proximoMarcado;
    if (proximo) proximoMarcado = true;
    return { percentual: m, atingido, proximo };
  });
}
