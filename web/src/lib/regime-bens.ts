// Modelos de Relacionamento e Regimes de Bens (Direito de Família Brasileiro & Psicologia Financeira)
// Cobre Comunhão Parcial (CC art. 1.658), Separação Total (CC art. 1.687),
// Proporcional aos Ganhos, Comunhão Universal (CC art. 1.667) e Arranjos de Grupo / Trisal (CC art. 981).

export type TipoRegimeBens =
  | "comunhao_parcial"
  | "separacao_total"
  | "proporcional_renda"
  | "comunhao_universal"
  | "livre_grupo";

export interface InfoRegimeBens {
  tipo: TipoRegimeBens;
  nome: string;
  resumo: string;
  regraRateioPadrao: "iguais" | "proporcional" | "privado_estrito" | "unificado";
  baseJuridica: string;
}

export function regrasDoRegime(tipo: TipoRegimeBens): InfoRegimeBens {
  switch (tipo) {
    case "comunhao_parcial":
      return {
        tipo,
        nome: "Comunhão Parcial de Bens (Regime Legal)",
        resumo: "O que for adquirido durante a união pertence a ambos em partes iguais (50/50). Contas da casa são divididas igualmente.",
        regraRateioPadrao: "iguais",
        baseJuridica: "Código Civil, Art. 1.658 — Regime padrão do casamento civil e da união estável no Brasil.",
      };
    case "separacao_total":
      return {
        tipo,
        nome: "Separação Total de Bens (Seu, Meu e Nosso)",
        resumo: "Cada pessoa administra seu próprio dinheiro e patrimônio. Apenas custos essenciais do lar entram no rateio comum; lazer pessoal é livre.",
        regraRateioPadrao: "privado_estrito",
        baseJuridica: "Código Civil, Art. 1.687 — Exige pacto antenupcial ou contrato de convivência em escritura pública.",
      };
    case "proporcional_renda":
      return {
        tipo,
        nome: "Proporcional aos Ganhos (Equidade)",
        resumo: "As contas da casa são divididas na proporção salarial de cada um (ex.: 65%/35%), garantindo que quem ganha menos mantenha fôlego financeiro.",
        regraRateioPadrao: "proporcional",
        baseJuridica: "Jurisprudência de Família — Princípio da assistência material mútua e equidade contributiva.",
      };
    case "comunhao_universal":
      return {
        tipo,
        nome: "Comunhão Universal de Bens",
        resumo: "Todos os bens passados e futuros de ambas as partes formam uma massa única compartilhada.",
        regraRateioPadrao: "unificado",
        baseJuridica: "Código Civil, Art. 1.667 — Exige pacto antenupcial prévio.",
      };
    case "livre_grupo":
      return {
        tipo,
        nome: "Arranjo Livre (Trisal / Grupo / República)",
        resumo: "Divisão flexível entre 3 ou mais membros com liquidação simplificada em lote para mínimo de transferências Pix.",
        regraRateioPadrao: "iguais",
        baseJuridica: "Código Civil, Art. 981 (Sociedade de Fato / Contrato Particular de Convivência).",
      };
  }
}

// Reparte 100 pontos percentuais proporcionalmente à renda líquida informada para cada membro.
export function calcularDivisaoPorRendas(
  rendas: { membroId: string; rendaLiquida: number }[],
): { partes: Record<string, number>; somaPartes: number } {
  if (rendas.length === 0) return { partes: {}, somaPartes: 0 };

  const totalRenda = rendas.reduce((acc, r) => acc + Math.max(0, r.rendaLiquida), 0);
  const partes: Record<string, number> = {};

  if (totalRenda <= 0) {
    // Rendas zeradas ou não informadas: divide em partes iguais com método dos maiores restos
    const base = Math.floor(10000 / rendas.length);
    let sobra = 10000 - base * rendas.length;
    for (const r of rendas) {
      const p = (base + (sobra > 0 ? 1 : 0)) / 100;
      if (sobra > 0) sobra--;
      partes[r.membroId] = p;
    }
    const somaPartes = Object.values(partes).reduce((acc, p) => acc + p, 0);
    return { partes, somaPartes: Math.round(somaPartes) };
  }

  // Divisão com conservação de 100,00% via maiores restos em centésimos de ponto
  const pontos = rendas.map((r) => {
    const renda = Math.max(0, r.rendaLiquida);
    const exato = (renda / totalRenda) * 10000;
    return {
      membroId: r.membroId,
      piso: Math.floor(exato),
      resto: exato - Math.floor(exato),
    };
  });

  const somaPisos = pontos.reduce((acc, p) => acc + p.piso, 0);
  let sobra = 10000 - somaPisos;

  // Ordena por maior resto para alocar a sobra de centésimos
  pontos.sort((a, b) => b.resto - a.resto);
  for (const p of pontos) {
    const extra = sobra > 0 ? 1 : 0;
    partes[p.membroId] = (p.piso + extra) / 100;
    if (sobra > 0) sobra--;
  }

  const somaPartes = Math.round(Object.values(partes).reduce((acc, p) => acc + p, 0));
  return { partes, somaPartes };
}

// Sugere se uma despesa deve ser registrada como "casal" ou "member" com base no regime de bens.
export function sugerirRateioItem(
  regime: TipoRegimeBens,
  tipoItem: "moradia" | "pessoal" | "patrimonio" | "filhos",
): "casal" | "member" {
  if (tipoItem === "moradia" || tipoItem === "filhos") {
    return "casal";
  }
  if (tipoItem === "pessoal") {
    return "member";
  }
  // Para bens duráveis / patrimônio:
  if (regime === "separacao_total") {
    return "member";
  }
  return "casal";
}
