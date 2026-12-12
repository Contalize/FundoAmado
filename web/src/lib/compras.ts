// Lista de compras (migration 0012). Lógica pura: seção do item, agrupamento e sugestões.
import { fmtBRL } from "./format";
import type { Tamanho } from "./produtos";

// Ordem do corredor: é a ordem em que as seções aparecem na tela. A mesma lista está no CHECK de
// itens_compra.secao (0012): mudou uma, muda a outra.
export const SECOES = [
  "Hortifruti",
  "Padaria",
  "Açougue e peixes",
  "Frios e laticínios",
  "Mercearia",
  "Bebidas",
  "Limpeza",
  "Higiene",
  "Pet",
  "Outros",
] as const;
export type SecaoCompra = (typeof SECOES)[number];

export const ehSecao = (valor: unknown): valor is SecaoCompra =>
  typeof valor === "string" && (SECOES as readonly string[]).includes(valor);

// Sem acento, minúsculas, espaço simples: "Água  Sanitária" e "agua sanitaria" são o mesmo item.
export const normalizar = (nome: string): string =>
  nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

// Vários itens num texto só: "leite, pão, ovos" ou uma lista colada do WhatsApp/notas, um por linha. Separa por
// linha, ";" e vírgula, menos a vírgula seguida de número ("queijo 0,5 kg" é um item). Tira o marcador de lista
// do começo ("- ", "• ", "1. ", "[ ] ") e as partes vazias.
export const separarItens = (texto: string): string[] =>
  texto
    .split(/[\n;]|,(?!\d)/)
    .map((parte) => parte.replace(/^\s*(?:[-*•–—]|\d+[.)]\s|\[[ xX]?\])\s*/, "").trim())
    .filter(Boolean);

export interface ItemCompraInterpretado {
  nome: string;
  quantidade: string | null;
  preco: number | null;
  secao: SecaoCompra;
}

// Linguagem natural ("2 Leite Integral 5,90", "3kg Frango", "Café R$ 18,90"): extrai quantidade inicial,
// preço final (com centavos ou R$) e sugere a seção pelo nome limpo.
export function interpretarItemCompra(entrada: string): ItemCompraInterpretado {
  let texto = entrada.trim().replace(/\s+/g, " ");
  let preco: number | null = null;
  let quantidade: string | null = null;

  // 1. Preço no fim: "R$ 5,90", "5,90", "5.90" (com centavos ou prefixo R$)
  const matchPreco = texto.match(/\s+(?:r\$\s*(\d+(?:[.,]\d{1,2})?)|(\d+[.,]\d{2}))$/i);
  if (matchPreco) {
    const numStr = (matchPreco[1] ?? matchPreco[2]).replace(",", ".");
    const n = Math.round(Number(numStr) * 100) / 100;
    if (precoValido(n)) {
      preco = n;
      texto = texto.slice(0, matchPreco.index).trim();
    }
  }

  // 2. Quantidade no início: "2 ", "2x ", "3kg ", "3 kg ", "500g ", "1,5 L "
  const matchQtd = texto.match(/^(\d+(?:[.,]\d+)?)\s*(x|un|und|kg|g|mg|l|ml|pct|cx|dz|lata|latas|garrafa|garrafas)?\b\s+(.+)$/i);
  if (matchQtd) {
    const num = matchQtd[1];
    const unid = matchQtd[2]?.toLowerCase();
    quantidade = unid && unid !== "x" ? `${num} ${unid}` : num;
    texto = matchQtd[3].trim();
  }

  const nome = texto || entrada.trim();
  return {
    nome,
    quantidade,
    preco,
    secao: sugerirSecao(nome),
  };
}

// Palavras que levam o item a uma seção (já sem acento). Casam a palavra inteira, com plural "s"/"es":
// "tomates" é Hortifruti, mas "sal" não casa com "salsicha". A ordem das chaves é a da checagem: o mais
// específico vem antes ("agua sanitaria" é Limpeza, "agua" é Bebidas; "pao de queijo" é Padaria).
const PALAVRAS: Record<Exclude<SecaoCompra, "Outros">, string[]> = {
  Pet: ["racao", "areia de gato", "areia higienica"],
  Limpeza: [
    "detergente", "sabao", "amaciante", "desinfetante", "agua sanitaria", "alvejante", "esponja",
    "saco de lixo", "multiuso", "limpador", "papel toalha", "guardanapo", "flanela", "vassoura", "rodo",
    "lava roupa", "lava loucas",
  ],
  Higiene: [
    "sabonete", "shampoo", "condicionador", "creme dental", "pasta de dente", "escova de dente",
    "fio dental", "desodorante", "papel higienico", "absorvente", "fralda", "cotonete", "algodao",
    "lenco umedecido", "barbeador", "enxaguante",
  ],
  Bebidas: [
    "agua", "refrigerante", "suco", "cerveja", "vinho", "cha", "energetico", "vodka", "whisky", "gin",
    "agua de coco",
  ],
  Padaria: ["pao", "bisnaguinha", "bolo", "torrada", "croissant", "rosca"],
  "Açougue e peixes": [
    "carne", "frango", "linguica", "bife", "picanha", "patinho", "acem", "costela", "peixe", "salmao",
    "tilapia", "camarao", "hamburguer", "file", "coxa", "sobrecoxa",
  ],
  "Frios e laticínios": [
    "leite", "queijo", "mussarela", "presunto", "iogurte", "manteiga", "margarina", "requeijao",
    "creme de leite", "nata", "salsicha", "mortadela", "peito de peru", "bacon", "cream cheese", "ricota",
  ],
  Hortifruti: [
    "alface", "tomate", "cebola", "alho", "batata", "cenoura", "banana", "maca", "laranja", "limao",
    "abacate", "mamao", "melancia", "abacaxi", "uva", "morango", "pera", "manga", "couve", "brocolis",
    "pepino", "abobrinha", "pimentao", "cheiro verde", "salsinha", "coentro", "ovo", "fruta", "verdura",
    "legume",
  ],
  Mercearia: [
    "arroz", "feijao", "macarrao", "massa", "molho", "oleo", "azeite", "sal",
    "acucar", "farinha", "cafe", "biscoito", "bolacha", "cereal", "aveia", "granola", "atum", "sardinha",
    "milho", "ervilha", "vinagre", "tempero", "maionese", "ketchup", "mostarda", "chocolate",
    "achocolatado", "gelatina", "fermento", "pipoca", "salgadinho", "geleia", "mel",
  ],
};

// Industrializados que levam o nome de um hortifruti: valem antes de tudo ("molho de tomate" não é hortifruti).
const INDUSTRIALIZADO = /(^| )(molho|extrato|geleia|polpa de tomate|tomate pelado|batata palha)s?( |$)/;

const REGRAS = (Object.entries(PALAVRAS) as [Exclude<SecaoCompra, "Outros">, string[]][]).map(
  ([secao, chaves]) => ({
    secao,
    casa: new RegExp(`(^| )(${chaves.join("|")})(s|es)?( |$)`),
  }),
);

// Sugere a seção pelo nome; o que não reconhece vai para "Outros" (a pessoa pode escolher na hora).
export function sugerirSecao(nome: string): SecaoCompra {
  const n = normalizar(nome);
  if (INDUSTRIALIZADO.test(n)) return "Mercearia";
  return REGRAS.find((r) => r.casa.test(n))?.secao ?? "Outros";
}

// ── Preço por item (0013) ───────────────────────────────────────

// "+ 0" troca o zero negativo (-0, que sobra de contas como 0,3 − 0,1 − 0,2) por 0: nunca "R$ -0,00".
const arredondar = (n: number) => Math.round(n * 100) / 100 + 0;

// Preço aceito: número finito, maior que zero e abaixo de 1 milhão (o mesmo limite do CHECK do banco).
export const precoValido = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n > 0 && n < 1_000_000;

// Soma só os itens que têm preço (centavos exatos, sem erro de ponto flutuante).
export function somarPrecos(itens: { preco?: number | null }[]): number {
  return arredondar(itens.reduce((s, i) => s + (i.preco ?? 0), 0));
}

// Extrai o multiplicador numérico da quantidade ("2", "3 un", "1,5 kg" → 2, 3, 1.5; vazio ou sem número inicial → 1).
// Grama, miligrama e mililitro são o tamanho do pacote, não quantos: "500 g Café 18,90" é um pacote de R$ 18,90.
export function multiplicadorQuantidade(quantidade?: string | null): number {
  if (!quantidade) return 1;
  const m = quantidade.trim().match(/^(\d+(?:[.,]\d+)?)\s*(\p{L}*)/u);
  if (!m) return 1;
  if (["g", "mg", "ml"].includes(m[2].toLowerCase())) return 1;
  const n = Number(m[1].replace(",", "."));
  return Number.isFinite(n) && n > 0 && n <= 10_000 ? n : 1;
}

// Quantidade escolhida ao bipar: inteiro de 2 a 99. 1 ou vazio = não grava (null: o item novo fica sem quantidade e o
// que já está na lista não é sobrescrito). Qualquer outra coisa ("400 g", "2,5", "0") é inválida: o tamanho da embalagem
// não pode virar quantidade.
export function quantidadeDoBipe(texto: string): number | null | "invalida" {
  const t = texto.trim();
  if (t === "") return null;
  if (!/^\d{1,3}$/.test(t)) return "invalida";
  const n = Number(t);
  if (n === 1) return null;
  return n >= 2 && n <= 99 ? n : "invalida";
}

// Extrai apenas a unidade de medida limpa de uma string de quantidade ("3 kg" → "kg", "2 un" → "un", "500 g" → "g", "2" → "un").
export function extrairUnidadeItem(quantidade?: string | null): string {
  if (!quantidade) return "un";
  const semNumero = quantidade.trim().replace(/^\d+(?:[.,]\d+)?\s*/, "").trim();
  return semNumero ? semNumero.slice(0, 20) : "un";
}

// Linha em centavos inteiros: quantidade em milésimos × preço em centavos, arredondado linha por linha. O total é a soma
// das linhas, então nunca diverge em 1 centavo do que cada uma mostra.
const centavosDaLinha = (preco: number | null | undefined, quantidade?: string | null) =>
  preco == null ? 0 : Math.round((Math.round(multiplicadorQuantidade(quantidade) * 1000) * Math.round(preco * 100)) / 1000);

export const totalDaLinha = (preco: number, quantidade?: string | null): number => centavosDaLinha(preco, quantidade) / 100;


// Os três grupos da tela. "Não tinha" e "Depois" (0038) não somam no total nem entram no carrinho; marcado no carrinho
// vale mais que a marca antiga.
export function dividirLista<T extends { comprado_em: string | null; situacao?: string | null }>(itens: T[]) {
  return {
    pendentes: itens.filter((i) => !i.comprado_em && !i.situacao),
    noCarrinho: itens.filter((i) => i.comprado_em),
    adiados: itens.filter((i) => !i.comprado_em && i.situacao),
  };
}

// Subtotal considerando quantidade × preço unitário de cada item com preço.
export function subtotalItens(itens: { preco?: number | null; quantidade?: string | null }[]): number {
  return itens.reduce((s, i) => s + centavosDaLinha(i.preco, i.quantidade), 0) / 100;
}

// ── Preço do pacote × por kg/litro ──────────────────────────────
// Sem coluna própria: quantidade em kg ou litro ("1,2 kg") quer dizer preço por kg/litro; qualquer outra é o número de
// pacotes, e o tamanho de cada um fica em pack_* (nunca na quantidade).

export type TipoDePreco = "pacote" | "kg" | "l";

export interface QuantidadeEEmbalagem {
  quantidade: string;
  embalagem: Tamanho | null;
}

export function tipoDePreco(quantidade?: string | null): TipoDePreco {
  const un = quantidade?.trim().match(/^\d+(?:[.,]\d+)?\s*(kg|l)$/i)?.[1].toLowerCase();
  return un === "kg" || un === "l" ? un : "pacote";
}

// "500 g" e "350 ml" digitados na quantidade são o tamanho de um pacote.
export const quantidadeEhTamanho = (quantidade: string): boolean => /^\d+(?:[.,]\d+)?\s*(g|ml|mg)$/i.test(quantidade.trim());

// O preço como a linha e a ficha o mostram. Por kg/litro leva a unidade e o total, para um "5 kg" a R$ 25 não passar
// despercebido como R$ 125.
export function resumoDoPreco(preco: number, quantidade?: string | null): string {
  const tipo = tipoDePreco(quantidade);
  return tipo === "pacote" ? fmtBRL(preco) : `${fmtBRL(preco)}/${tipo} · ${fmtBRL(totalDaLinha(preco, quantidade))}`;
}

// A conta à vista, para preço unitário e total não se confundirem: "2 × R$ 5,50 = R$ 11,00". Um só pacote não tem conta.
export function contaDaLinha(preco: number, quantidade?: string | null): string | null {
  const tipo = tipoDePreco(quantidade);
  const total = fmtBRL(totalDaLinha(preco, quantidade));
  if (tipo !== "pacote") return `${quantidade!.trim()} × ${fmtBRL(preco)}/${tipo} = ${total}`;
  const n = multiplicadorQuantidade(quantidade);
  return n === 1 ? null : `${String(n).replace(".", ",")} × ${fmtBRL(preco)} = ${total}`;
}

const lerQuantidade = (quantidade: string) => {
  const m = quantidade.trim().match(/^(\d+(?:[.,]\d+)?)\s*(.*)$/);
  return m ? { n: Number(m[1].replace(",", ".")), un: m[2].trim() } : null;
};
const escrever = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");

export function mudarTipoDePreco(quantidade: string, embalagem: Tamanho | null, novo: TipoDePreco): QuantidadeEEmbalagem {
  const atual = tipoDePreco(quantidade);
  if (novo === atual) return { quantidade, embalagem };
  const q = lerQuantidade(quantidade);
  // "5 kg" vira um pacote de 5 kg.
  if (novo === "pacote") {
    return { quantidade: "1", embalagem: q && atual !== "pacote" ? { tamanho: q.n, unidade: atual, pacote: 1 } : embalagem };
  }
  const miudo = novo === "kg" ? "g" : "ml";
  let peso: number | null = null;
  if (atual === "pacote") {
    if (q && q.un.toLowerCase() === miudo) peso = q.n / 1000;
    else if (embalagem && (embalagem.unidade === novo || embalagem.unidade === miudo)) {
      const cada = (embalagem.tamanho * embalagem.pacote) / (embalagem.unidade === miudo ? 1000 : 1);
      peso = cada * multiplicadorQuantidade(quantidade);
    }
  }
  return { quantidade: `${escrever(peso ?? q?.n ?? 1)} ${novo}`, embalagem: null };
}

// Botões − e +: um pacote por vez, ou 0,1 kg/litro. Texto livre ("meia dúzia") não muda.
export function passoQuantidade(quantidade: string, embalagem: Tamanho | null, sentido: 1 | -1): QuantidadeEEmbalagem {
  const igual = { quantidade, embalagem };
  const tipo = tipoDePreco(quantidade);
  const q = lerQuantidade(quantidade);
  if (!q) return !quantidade.trim() && sentido > 0 ? { quantidade: "2", embalagem } : igual;
  if (quantidadeEhTamanho(quantidade)) {
    const un = q.un.toLowerCase();
    if (sentido < 0 || un === "mg") return igual;
    return { quantidade: "2", embalagem: { tamanho: q.n, unidade: un as "g" | "ml", pacote: 1 } };
  }
  const passo = tipo === "pacote" ? 1 : 0.1;
  const n = Math.round((q.n + sentido * passo) * 1000) / 1000;
  if (n < passo) return igual;
  return { quantidade: q.un ? `${escrever(n)} ${tipo === "pacote" ? q.un : tipo}` : escrever(n), embalagem };
}

// Total (quantidade × preço) só quando NENHUM item ficou sem preço: um total parcial pareceria completo e subestimaria o
// gasto.
export function totalSeTodosComPreco(itens: { preco?: number | null; quantidade?: string | null }[]): number | null {
  if (itens.length === 0 || itens.some((i) => i.preco == null)) return null;
  return subtotalItens(itens);
}

// Último preço registrado para o nome (mesmo item com outra grafia conta). `historico` vem do mais novo para
// o mais antigo. Só vale preço do mesmo tipo do destino: o de um pacote não é o de um kg, e vice-versa.
export function ultimoPreco(
  historico: { nome: string; preco?: number | null; quantidade?: string | null }[],
  nome: string,
  tipo: TipoDePreco = "pacote",
): number | null {
  const chave = normalizar(nome);
  return (
    historico.find((h) => h.preco != null && tipoDePreco(h.quantidade) === tipo && normalizar(h.nome) === chave)?.preco ?? null
  );
}

export interface VariacaoPrecoItem {
  diffPct: number;
  subiuMuito: boolean; // > 15% acima da referência
  maisBarato: boolean; // <= -5% abaixo da referência
}

// Compara o preço atual na gôndola com o último preço pago pela família (alerta de inflação > 15% ou economia).
export function variacaoPreco(
  precoAtual: number | null | undefined,
  precoReferencia: number | null | undefined,
): VariacaoPrecoItem | null {
  if (precoAtual == null || precoReferencia == null || precoAtual <= 0 || precoReferencia <= 0) return null;
  const diffPct = Math.round(((precoAtual - precoReferencia) / precoReferencia) * 100);
  if (diffPct === 0) return null;
  return {
    diffPct,
    subiuMuito: diffPct >= 15,
    maisBarato: diffPct <= -5,
  };
}

// ── Orçamento do mercado ────────────────────────────────────────

export interface SituacaoDoMercado {
  restante: number; // orçado − gasto do mês (negativo = estourou)
  aposALista: number; // orçado − gasto − estimado da lista (negativo = a lista passa do orçamento)
  pct: number; // 0..100: quanto do orçamento já foi gasto
  pctComLista: number; // 0..100: gasto + estimado da lista
  estourou: boolean;
  estouraComLista: boolean;
}

// Onde o mês está no mercado e como ficaria depois desta lista. `estimado` é a soma dos preços dos itens da
// lista (0 quando ninguém colocou preço: aí só vale o que já foi gasto).
export function situacaoDoMercado(orcado: number, gasto: number, estimado: number): SituacaoDoMercado {
  const pct = (v: number) => (orcado > 0 ? Math.min(100, Math.max(0, (v / orcado) * 100)) : 0);
  return {
    restante: arredondar(orcado - gasto),
    aposALista: arredondar(orcado - gasto - estimado),
    pct: pct(gasto),
    pctComLista: pct(gasto + estimado),
    estourou: orcado > 0 && arredondar(gasto) > orcado,
    estouraComLista: orcado > 0 && arredondar(gasto + estimado) > orcado,
  };
}

// ── Repetir a última compra ─────────────────────────────────────

// "Limpar comprados" e "Fechar compra" arquivam todos os itens de uma vez, com o mesmo instante: a última
// compra é o conjunto de itens com o arquivamento mais recente.
export function ultimaCompra<T extends { arquivado_em: string | null }>(arquivados: T[]): T[] {
  const instantes = arquivados.map((a) => a.arquivado_em).filter((x): x is string => !!x);
  if (instantes.length === 0) return [];
  const ultimo = instantes.reduce((a, b) => (a > b ? a : b));
  return arquivados.filter((a) => a.arquivado_em === ultimo);
}

// Categoria de despesa que costuma receber o gasto do mercado: a que tem "supermercado" no nome e, na falta
// dela, a que tem "mercado". Sem nenhuma, a pessoa escolhe no formulário.
export function categoriaDoMercado(categorias: { id: string; nome: string }[]): string | undefined {
  const normalizadas = categorias.map((c) => ({ id: c.id, nome: normalizar(c.nome) }));
  return (
    normalizadas.find((c) => c.nome.includes("supermercado")) ?? normalizadas.find((c) => c.nome.includes("mercado"))
  )?.id;
}

interface ComSecao {
  secao: SecaoCompra;
}

// A ordem em que a pessoa pegou as coisas na última compra é a ordem do mercado dela: as seções daquela compra vêm
// primeiro, na ordem em que foram marcadas; as outras seguem a do corredor.
export function ordemDasSecoes(ultima: { secao: SecaoCompra; comprado_em: string | null }[]): SecaoCompra[] {
  const marcadas = ultima
    .filter((i) => i.comprado_em && ehSecao(i.secao))
    .sort((a, b) => Date.parse(a.comprado_em!) - Date.parse(b.comprado_em!))
    .map((i) => i.secao);
  return [...new Set([...marcadas, ...SECOES])];
}

// Itens agrupados por seção, na ordem do corredor (ou na aprendida); seção sem item não aparece. Dentro dela, a
// ordem recebida (a de inclusão) se mantém.
export function agruparPorSecao<T extends ComSecao>(
  itens: T[],
  ordem: readonly SecaoCompra[] = SECOES,
): { secao: SecaoCompra; itens: T[] }[] {
  return ordem.map((secao) => ({ secao, itens: itens.filter((i) => i.secao === secao) })).filter(
    (g) => g.itens.length > 0,
  );
}

export interface ItemDeHistorico {
  nome: string;
  secao: SecaoCompra;
}

// Itens que já foram à lista ao menos `minimo` vezes e não estão nela agora, do mais para o menos
// repetido (empate: o mais recente). `historico` vem do mais novo para o mais antigo; o nome e a seção
// exibidos são os do uso mais recente.
export function itensFrequentes(
  historico: ItemDeHistorico[],
  naLista: string[],
  { minimo = 2, max = 12 }: { minimo?: number; max?: number } = {},
): ItemDeHistorico[] {
  const presentes = new Set(naLista.map(normalizar));
  const contagem = new Map<string, { item: ItemDeHistorico; vezes: number; recencia: number }>();
  historico.forEach((h, i) => {
    const chave = normalizar(h.nome);
    if (!chave || presentes.has(chave)) return;
    const atual = contagem.get(chave);
    if (atual) atual.vezes += 1;
    else contagem.set(chave, { item: h, vezes: 1, recencia: i });
  });
  return [...contagem.values()]
    .filter((c) => c.vezes >= minimo)
    .sort((a, b) => b.vezes - a.vezes || a.recencia - b.recencia)
    .slice(0, max)
    .map((c) => c.item);
}

export interface ItemAcabando extends ItemDeHistorico {
  intervalo: number; // dias entre uma compra e outra (mediana)
  diasDesde: number; // dias desde a última compra
}

const DIA_MS = 86_400_000;

// "Pode estar acabando": item comprado em ao menos `minimoCompras` dias diferentes cujo intervalo de costume já
// passou desde a última compra, e que não está na lista. Do mais para o menos atrasado (dias desde ÷ intervalo).
// Conta só o que foi marcado como comprado. O dia é o de UTC: o fuso só desloca a virada do dia, não o ritmo.
// `historico` vem do mais novo para o mais antigo; o nome e a seção exibidos são os do uso mais recente.
export function itensAcabando(
  historico: (ItemDeHistorico & { comprado_em: string | null })[],
  naLista: string[],
  hoje: Date,
  { minimoCompras = 3, max = 6 }: { minimoCompras?: number; max?: number } = {},
): ItemAcabando[] {
  const presentes = new Set(naLista.map(normalizar));
  const porItem = new Map<string, { item: ItemDeHistorico; dias: Set<number> }>();
  for (const h of historico) {
    const chave = normalizar(h.nome);
    if (!h.comprado_em || !chave || presentes.has(chave)) continue;
    if (!porItem.has(chave)) porItem.set(chave, { item: { nome: h.nome, secao: h.secao }, dias: new Set() });
    porItem.get(chave)!.dias.add(Math.floor(Date.parse(h.comprado_em) / DIA_MS));
  }
  const hojeDia = Math.floor(hoje.getTime() / DIA_MS);
  const acabando: ItemAcabando[] = [];
  for (const { item, dias } of porItem.values()) {
    if (dias.size < minimoCompras) continue;
    const ordem = [...dias].sort((a, b) => a - b);
    const intervalos = ordem.slice(1).map((d, i) => d - ordem[i]).sort((a, b) => a - b);
    const meio = intervalos.length / 2;
    const intervalo = Math.round(
      intervalos.length % 2 ? intervalos[Math.floor(meio)] : (intervalos[meio - 1] + intervalos[meio]) / 2,
    );
    const diasDesde = hojeDia - ordem[ordem.length - 1];
    if (diasDesde >= intervalo) acabando.push({ ...item, intervalo, diasDesde });
  }
  return acabando.sort((a, b) => b.diasDesde / b.intervalo - a.diasDesde / a.intervalo).slice(0, max);
}

// "Estou no mercado": o início da compra fica no aparelho por até 12 h (esquecido ligado, some sozinho).
export const COMPRA_EXPIRA_MS = 12 * 60 * 60 * 1000;

// Tempo desde o início da compra, em minutos (sem segundos correndo): "menos de 1 min", "23 min", "1 h 05".
export function tempoDeCompra(inicio: number, agora: number): string {
  const min = Math.max(0, Math.floor((agora - inicio) / 60000));
  if (min < 1) return "menos de 1 min";
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

export interface ItemParecido {
  id: string;
  nome: string;
  quantidade: string | null; // a do item que já está na lista
  acrescimo: string | null; // a digitada agora
  preco: number | null; // o digitado agora
  marcado: string | null; // "no carrinho" ou "deixado de lado"
  soma: string | null; // null = não dá para somar
}

// Palavras que dizem a embalagem, não o produto: "Cerveja lata 350 ml" e "Cerveja" são o mesmo item.
const EMBALAGENS = new Set("lata garrafa pacote pct caixa cx sache saco pet long neck un unidade litro kg g mg ml l".split(" "));

function chaveDoProduto(nome: string): string {
  return normalizar(nome)
    .replace(/\d+(?:[.,]\d+)?\s*(?:kg|g|mg|ml|l)?(?![a-z])/g, " ")
    .split(" ")
    .map((p) => p.replace(/s$/, ""))
    .filter((p) => p && !EMBALAGENS.has(p))
    .join(" ");
}

export function ehMesmoProduto(a: string, b: string): boolean {
  if (normalizar(a) === normalizar(b)) return true;
  const chave = chaveDoProduto(a);
  return chave !== "" && chave === chaveDoProduto(b);
}

// A quantidade do item é texto: só soma contagem com contagem ("12", vazio = 1) ou a mesma medida ("2 kg").
// null = não dá para somar sem inventar; aí só resta adicionar separado.
export function somarQuantidades(a: string | null | undefined, b: string | null | undefined): string | null {
  const ler = (q: string | null | undefined) => {
    const t = q?.trim() || "1";
    const m = t.match(/^(\d+(?:[.,]\d+)?)\s*(kg|l)?$/i);
    if (!m) return null;
    const n = Number(m[1].replace(",", "."));
    const un = m[2]?.toLowerCase() ?? "";
    return un || Number.isInteger(n) ? { n, un } : null;
  };
  const x = ler(a);
  const y = ler(b);
  if (!x || !y || x.un !== y.un) return null;
  const soma = Math.round((x.n + y.n) * 1000) / 1000;
  if (soma <= 0 || soma > 999) return null;
  return `${String(soma).replace(".", ",")}${x.un ? ` ${x.un}` : ""}`;
}
