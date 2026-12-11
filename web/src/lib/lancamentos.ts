import type { ResponsavelTipo, StatusPagamento, TipoLancamento } from "@/lib/supabase/types";
import { numeroBR, VALOR_MAXIMO } from "@/lib/form";

export interface ParcelaCalculada {
  data: string; // YYYY-MM-DD — competência da parcela
  dataPagamento: string; // YYYY-MM-DD
  valor: number;
  parcelaNum: number;
  parcelaTotal: number;
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// O mesmo dia, `meses` depois; no mês mais curto, o último dia (31/01 → 28/02): sem isso o Date() do JS transborda para
// o mês seguinte.
function somarMeses(d: Date, meses: number): Date {
  const ultimoDia = new Date(d.getFullYear(), d.getMonth() + meses + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + meses, Math.min(d.getDate(), ultimoDia));
}

// Parte do parcelamento do saveLancamento (Código.gs:1870-1931). A 1ª parcela conta na data da compra, como à vista, e
// cada uma das seguintes um mês depois (quando o dinheiro sai é o vencimento); a última absorve o arredondamento.
export function gerarParcelas(
  valorTotal: number,
  parcelas: number,
  dataCompra: Date,
  dataPagamentoBase?: Date,
): ParcelaCalculada[] {
  const n = Math.max(1, Math.min(48, Math.floor(parcelas)));
  const totalC = Math.round(valorTotal * 100);
  // Menos de 1 centavo por parcela deixaria a última negativa (R$ 0,05 em 10x): não há parcelamento possível.
  if (totalC < n) return [];
  const baseC = Math.floor(totalC / n);
  const ultimaC = totalC - baseC * (n - 1);
  const dtPagBase =
    dataPagamentoBase ?? new Date(dataCompra.getFullYear(), dataCompra.getMonth() + 1, 20);

  const out: ParcelaCalculada[] = [];
  for (let i = 0; i < n; i++) {
    const valor = (i < n - 1 ? baseC : ultimaC) / 100;

    out.push({
      data: toIsoDate(somarMeses(dataCompra, i)),
      dataPagamento: toIsoDate(somarMeses(dtPagBase, i)),
      valor,
      parcelaNum: i + 1,
      parcelaTotal: n,
    });
  }
  return out;
}

// Categoria não tem coluna de tipo: o grupo (nivel1) é que separa. Investimento vale
// nos dois lados — aporte é saída, resgate é entrada.
export function categoriaServeTipo(nivel1: string, tipo: TipoLancamento): boolean {
  return tipo === "Despesa" ? nivel1 !== "Receita" : nivel1 === "Receita" || nivel1 === "Investimento";
}

// Sugestões do datalist (conta, fornecedor): o que já foi digitado, do mais usado pro menos.
// Agrupa sem diferenciar maiúsculas ("Nubank"/"nubank") e mostra a grafia mais recente,
// então espere `valores` do lançamento mais novo pro mais antigo.
export function sugestoesDeTexto(valores: (string | null)[]): string[] {
  const usos = new Map<string, { texto: string; n: number }>();
  for (const bruto of valores) {
    const texto = bruto?.trim();
    if (!texto) continue;
    const uso = usos.get(texto.toLowerCase());
    if (uso) uso.n += 1;
    else usos.set(texto.toLowerCase(), { texto, n: 1 });
  }
  return [...usos.values()]
    .sort((a, b) => b.n - a.n || a.texto.localeCompare(b.texto))
    .map((u) => u.texto);
}

// Status de um fixo ao virar lançamento: só o débito automático que já venceu entra "Pago" sozinho.
// O resto fica "A Pagar" até alguém baixar, para nada ser dado como pago sem ter sido (o Início avisa
// o que vence, e "Marcar pago" é um toque).
export function statusDaFixa(formaNome: string | undefined, vencimento: string, hoje: string): StatusPagamento {
  return ehDebitoAutomatico(formaNome) && vencimento <= hoje ? "Pago" : "A Pagar";
}

// A forma é de cartão de crédito? Uma regra só para o app todo: "Crédito", "Cartão de crédito", "cartao de credito".
export function ehCredito(formaNome: string | null | undefined): boolean {
  return normalizarDescricao(formaNome ?? "").includes("credito");
}

// "Débito Automático", "Pix Automático" e variações: o banco debita sozinho, ninguém "paga".
export function ehDebitoAutomatico(formaNome: string | undefined): boolean {
  return normalizarDescricao(formaNome ?? "").includes("automatico");
}

// "3/4" para a 3ª de 4 parcelas; vazio se o lançamento não é parcelado.
export function parcelaTexto(num: number | null, total: number | null): string {
  return num !== null && total !== null ? `${num}/${total}` : "";
}

// Chave de comparação de descrições: "Padaria  São João" e "padaria sao joao" são a mesma.
export function normalizarDescricao(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export interface SugestoesCategoria {
  // Ids das categorias mais usadas em cada tipo, da mais à menos usada.
  frequentes: Record<TipoLancamento, string[]>;
  // Última categoria usada em cada descrição (chave: normalizarDescricao).
  porDescricao: Record<string, string>;
}

// Atalhos do formulário: as categorias que a família mais usa e a que costuma acompanhar cada
// descrição. Espere `historico` do lançamento mais novo pro mais antigo.
export function sugestoesDeCategoria(
  historico: { descricao: string; categoria_id: string; tipo: TipoLancamento }[],
  max = 6,
): SugestoesCategoria {
  const usos: Record<TipoLancamento, Map<string, number>> = { Despesa: new Map(), Receita: new Map() };
  const porDescricao = new Map<string, string>();
  for (const l of historico) {
    usos[l.tipo].set(l.categoria_id, (usos[l.tipo].get(l.categoria_id) ?? 0) + 1);
    const chave = normalizarDescricao(l.descricao);
    if (chave && !porDescricao.has(chave)) porDescricao.set(chave, l.categoria_id);
  }
  const maisUsadas = (mapa: Map<string, number>) =>
    [...mapa.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, max)
      .map(([id]) => id);
  return {
    frequentes: { Despesa: maisUsadas(usos.Despesa), Receita: maisUsadas(usos.Receita) },
    porDescricao: Object.fromEntries(porDescricao),
  };
}

export function categoriaSugerida(porDescricao: Record<string, string>, descricao: string): string | null {
  const chave = normalizarDescricao(descricao);
  // hasOwn: "constructor" e afins existem em todo objeto e não são sugestões.
  return chave && Object.hasOwn(porDescricao, chave) ? porDescricao[chave] : null;
}

export function ultimosValoresPorDescricao(
  historico: { descricao: string; valor?: number | null }[],
): Record<string, number> {
  const mapa = new Map<string, number>();
  for (const l of historico) {
    const chave = normalizarDescricao(l.descricao);
    if (chave && typeof l.valor === "number" && l.valor > 0 && !mapa.has(chave)) {
      mapa.set(chave, l.valor);
    }
  }
  return Object.fromEntries(mapa);
}

export function valorSugerido(porDescricao: Record<string, number> | undefined, descricao: string): number | null {
  if (!porDescricao) return null;
  const chave = normalizarDescricao(descricao);
  return chave && Object.hasOwn(porDescricao, chave) ? porDescricao[chave] : null;
}

export interface TextoLivreInterpretado {
  descricao: string;
  valor: number | null;
  formaPagamentoId: string | null;
  categoriaId: string | null;
}

// Interpreta atalho rápido como "mercado 87,50 pix" ou "R$ 1.250,00 aluguel boleto".
export function interpretarTextoLivre(
  entrada: string,
  opcoes: {
    formas: { id: string; nome: string }[];
    categorias: { id: string; nome: string; nivel1: string }[];
    porDescricao: Record<string, string>;
    tipo: TipoLancamento;
    // O valor veio de campo próprio: nenhum número do texto é valor ("2 pães" segue "2 pães").
    semValor?: boolean;
  },
): TextoLivreInterpretado {
  // Vários números ("2 pães 12,50"): vale o que tem R$ ou casas decimais/milhar. Sem essa pista e com mais de um
  // número ("Luz 120 dia 5", "3 cafés 15"), não adivinha: o valor fica vazio e a pessoa informa.
  const candidatos = [...entrada.matchAll(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)/gi)].filter((m) => {
    const n = numeroBR(m[1]);
    return Number.isFinite(n) && n > 0;
  });
  const escolhido = opcoes.semValor
    ? undefined
    : candidatos.find((m) => /^r\$/i.test(m[0])) ??
    candidatos.find((m) => /[.,]\d{1,2}$|\d\.\d{3}/.test(m[1])) ??
    (candidatos.length === 1 ? candidatos[0] : undefined);

  let resto = entrada;
  let valor: number | null = null;
  if (escolhido) {
    valor = Number(numeroBR(escolhido[1]).toFixed(2));
    resto = entrada.slice(0, escolhido.index) + " " + entrada.slice((escolhido.index ?? 0) + escolhido[0].length);
  }
  resto = resto.replace(/\br\$/gi, " ");

  const palavras = resto
    .trim()
    .split(/\s+/)
    .map((p) => p.replace(/^[.,;:-]+|[.,;:-]+$/g, ""))
    .filter(Boolean);
  const palavrasNorm = palavras.map(normalizarDescricao);

  let formaPagamentoId: string | null = null;
  const formasOrdenadas = opcoes.formas
    .map((f) => ({ id: f.id, tokens: normalizarDescricao(f.nome).split(" ").filter(Boolean) }))
    .filter((f) => f.tokens.length > 0)
    .sort((a, b) => b.tokens.length - a.tokens.length);

  buscaForma: for (const f of formasOrdenadas) {
    for (let i = 0; i <= palavrasNorm.length - f.tokens.length; i++) {
      if (f.tokens.every((t, k) => palavrasNorm[i + k] === t)) {
        formaPagamentoId = f.id;
        palavras.splice(i, f.tokens.length);
        break buscaForma;
      }
    }
  }

  let descricao = palavras.join(" ").trim();
  if (descricao && descricao === descricao.toLowerCase()) {
    descricao = descricao.charAt(0).toUpperCase() + descricao.slice(1);
  }

  const validas = opcoes.categorias.filter((c) => categoriaServeTipo(c.nivel1, opcoes.tipo));
  const doHistorico = categoriaSugerida(opcoes.porDescricao, descricao);
  let categoriaId = doHistorico && validas.some((c) => c.id === doHistorico) ? doHistorico : null;

  const descNorm = normalizarDescricao(descricao);
  if (!categoriaId && descNorm) {
    const palavrasDesc = descNorm.split(" ").filter((p) => p.length >= 3);
    const achada =
      validas.find((c) => {
        const catNorm = normalizarDescricao(c.nome);
        return catNorm.includes(descNorm) || (catNorm.length >= 3 && descNorm.includes(catNorm));
      }) ??
      validas.find((c) => {
        const catNorm = normalizarDescricao(c.nome);
        return palavrasDesc.some((p) => catNorm.includes(p));
      });
    categoriaId = achada?.id ?? null;
  }

  return { descricao, valor, formaPagamentoId, categoriaId };
}

export interface LancamentoFormInput {
  data: string;
  descricao: string;
  categoriaId: string;
  formaPagamentoId: string;
  tipo: TipoLancamento;
  respType: ResponsavelTipo;
  respMemberId: string | null;
  splitPct: number | null;
  valor: number;
  conta: string;
  obs: string;
  fornecedor: string;
  dataPagamento: string;
  statusPagamento: StatusPagamento;
  parcelas: number;
}

// Port simplificado de normalizeLancamentoInput_ (Código.gs:420-475):
// mesma ideia (validar antes de gravar), sem a parte de "existing" (aqui
// o form já manda o objeto completo tanto pra criar quanto pra editar).
// aaaa-mm-dd entre 2000 e 2100, como o check do banco (migration 0018): o <input type="date"> aceita ano de 6 dígitos.
// `desde`: o piso, para datas que podem ser mais antigas (nascimento de pet).
export const dataNaFaixa = (d: string, desde = "2000-01-01") => {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d) || d < desde || d > "2100-12-31") return false;
  const dt = new Date(`${d}T12:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === d;
};

export function validarLancamento(input: Partial<LancamentoFormInput>): string | null {
  if (!input.data) return "Informe a data.";
  if (!dataNaFaixa(input.data)) return "Informe uma data entre os anos 2000 e 2100.";
  if (input.dataPagamento && !dataNaFaixa(input.dataPagamento)) {
    return "Informe uma data de pagamento entre os anos 2000 e 2100.";
  }
  if (!input.descricao?.trim()) return "Informe a descrição.";
  // Os mesmos limites do banco (migration 0018).
  if (input.descricao.length > 200) return "A descrição pode ter até 200 caracteres.";
  if ((input.obs?.length ?? 0) > 2000) return "A observação pode ter até 2000 caracteres.";
  if ((input.fornecedor?.length ?? 0) > 200) return "“Onde foi?” pode ter até 200 caracteres.";
  if ((input.conta?.length ?? 0) > 200) return 'O campo "Cartão / banco" pode ter até 200 caracteres.';
  if (!input.categoriaId) return "Selecione uma categoria.";
  if (!input.formaPagamentoId) return "Selecione a forma de pagamento.";
  if (!input.valor || !Number.isFinite(input.valor) || input.valor <= 0) return "Informe um valor maior que zero.";
  if (input.valor >= VALOR_MAXIMO) return "Valor acima do limite.";
  const nParcelas = Math.max(1, Math.min(48, Math.floor(input.parcelas || 1)));
  if (nParcelas > 1 && Math.round(input.valor * 100) < nParcelas) {
    return "Valor muito baixo para a quantidade de parcelas.";
  }
  if (input.respType === "member" && !input.respMemberId) return "Selecione quem pagou.";
  if (input.respType === "casal") {
    const pct = input.splitPct;
    if (pct === null || pct === undefined) return "Informe a divisão entre o casal.";
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return "A divisão do casal deve ficar entre 0% e 100%.";
    }
  }
  return null;
}

// Totais de uma lista do Extrato: receita e despesa somadas à parte (nunca com o mesmo sinal), saldo = receitas − despesas.
// Em centavos inteiros para a soma de muitos valores não acumular erro de ponto flutuante.
export function totaisDaLista(linhas: { tipo: TipoLancamento; valor: number }[]): {
  receitas: number;
  despesas: number;
  saldo: number;
} {
  let receitas = 0;
  let despesas = 0;
  for (const l of linhas) {
    const centavos = Math.round(l.valor * 100);
    if (l.tipo === "Receita") receitas += centavos;
    else despesas += centavos;
  }
  return { receitas: receitas / 100, despesas: despesas / 100, saldo: (receitas - despesas) / 100 };
}

// Busca do Extrato: sem acento e sem maiúscula ("acucar" acha "Açúcar").
export function normalizarBusca(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// Padrão do `ilike` da busca em todos os meses. O banco não ignora acento, então toda vogal, o "c" (ç) e qualquer
// caractere que não seja letra ou dígito viram "_" (um caractere qualquer): o banco devolve um superconjunto e a
// conferência exata, sem acento, é a de `normalizarBusca` depois. Isso também mata %, _, \, vírgula e parênteses,
// que teriam sentido no `ilike` ou no `.or()` do PostgREST.
export function padraoDeBusca(texto: string): string | null {
  const limpo = normalizarBusca(texto).trim();
  if (!limpo) return null;
  return `%${limpo.replace(/[^bdfghjklmnpqrstvwxyz0-9]/g, "_")}%`;
}
