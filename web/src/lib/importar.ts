// Leitura de extrato bancário (OFX e CSV) para a importação. Funções puras: o arquivo é lido no navegador e o
// resultado vira a prévia; nada aqui fala com o banco.
import { VALOR_MAXIMO } from "@/lib/form";
import { normalizarDescricao } from "@/lib/lancamentos";

export type TipoImportado = "Despesa" | "Receita";

export interface LinhaImportada {
  data: string; // AAAA-MM-DD
  descricao: string;
  valor: number; // sempre > 0; o sinal virou `tipo`
  tipo: TipoImportado;
  // Identifica a linha do extrato: importar de novo não duplica (única por família no banco, 0015).
  chave: string;
}

export interface ResultadoLeitura {
  formato: "ofx" | "csv";
  linhas: LinhaImportada[];
  avisos: string[];
}

// O que a tela manda para gravar: as linhas já com a categoria escolhida para cada uma.
export interface LinhaParaImportar extends LinhaImportada {
  categoriaId: string;
}

export interface EntradaImportacao {
  linhas: LinhaParaImportar[];
  formaPagamentoId: string;
  // "eu" = gasto só do usuário; "casal" = dividido entre os membros (50/50, ou 100% se está sozinho).
  respType: "casal" | "eu";
}

export interface ResultadoImportacao {
  error: string | null;
  inseridos?: number;
  ignorados?: number; // já existiam (mesma chave): não entram de novo
  importId?: string; // o lote, para "Desfazer importação"
}

// Um extrato mensal tem de dezenas a poucas centenas de linhas; o teto protege o navegador e o banco.
export const MAX_LINHAS = 1000;
export const MAX_DESCRICAO = 120;

const emCentavos = (n: number) => Math.round(n * 100) / 100;

// Valor que cabe num lançamento (numeric(12,2) e o teto do servidor): zero, absurdo ou infinito viram "linha ignorada".
const valorAceito = (n: number | null): n is number => n !== null && Number.isFinite(n) && n !== 0 && Math.abs(n) < VALOR_MAXIMO;

// Bancos brasileiros ainda entregam OFX/CSV em Windows-1252: sem isso "Café" vira "Caf�".
export function decodificarExtrato(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// "  PADARIA   SÃO &amp; JOÃO " → "PADARIA SÃO & JOÃO"
function limparTexto(texto: string): string {
  return texto
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_DESCRICAO);
}

function dataValida(ano: number, mes: number, dia: number): string | null {
  if (ano < 2000 || ano > 2100 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

// Aceita 2026-01-15, 15/01/2026, 15-01-2026, 15.01.2026, 15/01/26 e 20260115 (OFX, com ou sem hora depois).
export function parseData(bruto: string | undefined): string | null {
  const s = (bruto ?? "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return dataValida(+m[1], +m[2], +m[3]);
  m = /^(\d{2})[/.-](\d{2})[/.-](\d{4})/.exec(s);
  if (m) return dataValida(+m[3], +m[2], +m[1]);
  m = /^(\d{2})[/.-](\d{2})[/.-](\d{2})$/.exec(s);
  if (m) return dataValida(2000 + +m[3], +m[2], +m[1]);
  m = /^(\d{4})(\d{2})(\d{2})/.exec(s);
  if (m) return dataValida(+m[1], +m[2], +m[3]);
  return null;
}

// Número como o banco brasileiro escreve: "1.234,56", "-R$ 12,30", "(12,30)", "12,30-", "1234.56".
// Um único ponto seguido de exatamente 3 dígitos ("1.234") é milhar, não decimal.
export function parseNumeroBR(bruto: string | undefined): number | null {
  let s = (bruto ?? "").trim();
  if (!s) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    s = s.slice(1, -1);
  }
  s = s.replace(/R\$|\s/g, "");
  if (/^-|-$/.test(s)) negativo = !negativo;
  s = s.replace(/^[+-]|-$/g, "");
  if (!/^[\d.,]+$/.test(s)) return null;

  const ponto = s.lastIndexOf(".");
  const virgula = s.lastIndexOf(",");
  let inteiro: string;
  let decimal = "";
  if (ponto >= 0 && virgula >= 0) {
    const i = Math.max(ponto, virgula); // o último dos dois é o separador decimal
    inteiro = s.slice(0, i).replace(/[.,]/g, "");
    decimal = s.slice(i + 1);
  } else if (virgula >= 0) {
    if (s.indexOf(",") !== virgula) return null;
    inteiro = s.slice(0, virgula);
    decimal = s.slice(virgula + 1);
  } else if (ponto >= 0) {
    const partes = s.split(".");
    const milhar = partes.length > 2 || (partes[1].length === 3 && partes[0].length <= 3 && partes[0] !== "0");
    if (milhar) inteiro = partes.join("");
    else {
      inteiro = partes[0];
      decimal = partes[1];
    }
  } else {
    inteiro = s;
  }
  const n = Number(`${inteiro || "0"}.${decimal || "0"}`);
  if (!Number.isFinite(n)) return null;
  return emCentavos(negativo ? -n : n);
}

// A mesma compra duas vezes no mesmo dia (dois cafés de R$ 6,00) tem que entrar as duas: a ordem dentro do
// arquivo desempata, e importar o mesmo arquivo de novo dá as mesmas chaves.
function chaveDeConteudo(linhas: Omit<LinhaImportada, "chave">[]): string[] {
  const vistas = new Map<string, number>();
  return linhas.map((l) => {
    const base = `${l.data}|${Math.round(l.valor * 100)}|${l.tipo === "Receita" ? "+" : "-"}|${normalizarDescricao(l.descricao)}`;
    const n = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, n);
    return `${base}|${n}`.slice(0, 200);
  });
}

// ── OFX ─────────────────────────────────────────────────────────

// OFX v1 é SGML sem tag de fechamento (<TAG>valor), v2 é XML (<TAG>valor</TAG>): em ambos o valor vai até o
// próximo "<" ou fim de linha.
function tag(texto: string, nome: string): string | undefined {
  const m = new RegExp(`<${nome}>([^<\\r\\n]*)`, "i").exec(texto);
  const valor = m?.[1].trim();
  return valor ? valor : undefined;
}

// OFX escreve "-1234.56" (ou, em alguns bancos, "-1234,56"). Qualquer outra notação ("1e308", "0x10") cai no
// leitor brasileiro, que só aceita dígitos e separadores.
function parseNumeroOfx(bruto: string | undefined): number | null {
  const s = (bruto ?? "").trim();
  if (!s) return null;
  if (/^[+-]?\d+([.,]\d+)?$/.test(s)) return emCentavos(Number(s.replace(",", ".")));
  return parseNumeroBR(s);
}

// Chaves iguais dentro do mesmo arquivo (banco que reaproveita o FITID) ganham "#2", "#3"…: cada linha precisa da sua.
function chavesUnicas(chaves: string[]): string[] {
  const vistas = new Map<string, number>();
  return chaves.map((c) => {
    const n = (vistas.get(c) ?? 0) + 1;
    vistas.set(c, n);
    return n === 1 ? c : `${c.slice(0, 190)}#${n}`;
  });
}

function lerOfx(texto: string): ResultadoLeitura {
  const avisos: string[] = [];
  const conta = tag(texto, "ACCTID") ?? "";
  const blocos = texto.split(/<STMTTRN>/i).slice(1);
  const brutas: (Omit<LinhaImportada, "chave"> & { fitid?: string })[] = [];
  let ignoradas = 0;

  for (const bloco of blocos) {
    const t = bloco.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0];
    const data = parseData(tag(t, "DTPOSTED"));
    const valor = parseNumeroOfx(tag(t, "TRNAMT"));
    if (!data || !valorAceito(valor)) {
      ignoradas += 1;
      continue;
    }
    const descricao = limparTexto(tag(t, "MEMO") ?? tag(t, "NAME") ?? "") || "Lançamento do extrato";
    brutas.push({ data, descricao, valor: Math.abs(valor), tipo: valor < 0 ? "Despesa" : "Receita", fitid: tag(t, "FITID") });
  }
  if (ignoradas > 0) avisos.push(`${ignoradas} ${ignoradas === 1 ? "linha foi ignorada" : "linhas foram ignoradas"} (sem data ou sem valor).`);

  // O FITID é a identidade que o banco dá à linha; sem ele, vale a chave pelo conteúdo.
  const porConteudo = chaveDeConteudo(brutas);
  const chaves = chavesUnicas(
    brutas.map((l, i) => (l.fitid ? `ofx:${conta}:${l.fitid}`.slice(0, 200) : `ofx-sem-id:${porConteudo[i]}`.slice(0, 200))),
  );
  const linhas = brutas.map((l, i) => ({ data: l.data, descricao: l.descricao, valor: l.valor, tipo: l.tipo, chave: chaves[i] }));
  return { formato: "ofx", linhas, avisos };
}

// ── CSV ─────────────────────────────────────────────────────────

function detectarDelimitador(amostra: string[]): string {
  const contar = (c: string) => amostra.reduce((s, l) => s + (l.match(new RegExp(c === "\t" ? "\t" : `\\${c}`, "g"))?.length ?? 0), 0);
  const candidatos = [";", ",", "\t"].map((c) => ({ c, n: contar(c) }));
  // Empate (ou nada): ponto e vírgula, o mais comum nos bancos brasileiros.
  return candidatos.reduce((a, b) => (b.n > a.n ? b : a), { c: ";", n: -1 }).c;
}

// Divide a linha respeitando aspas ("Padaria, Centro";12,50).
function dividirLinha(linha: string, delimitador: string): string[] {
  const celulas: string[] = [];
  let atual = "";
  let dentro = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (ch === '"') {
      if (dentro && linha[i + 1] === '"') {
        atual += '"';
        i += 1;
      } else dentro = !dentro;
    } else if (ch === delimitador && !dentro) {
      celulas.push(atual);
      atual = "";
    } else atual += ch;
  }
  celulas.push(atual);
  return celulas.map((c) => c.trim());
}

interface MapaDeColunas {
  data: number;
  descricao: number;
  valor: number; // -1 quando o extrato separa crédito e débito
  credito: number;
  debito: number;
}

function mapearColunas(cabecalho: string[]): MapaDeColunas | null {
  const nomes = cabecalho.map(normalizarDescricao);
  const achar = (...regras: RegExp[]) => {
    for (const r of regras) {
      const i = nomes.findIndex((n) => r.test(n));
      if (i >= 0) return i;
    }
    return -1;
  };
  const data = achar(/^(data|date|dt)( |$)/, /^data /, /^dia$/);
  const valor = achar(/^(valor|amount|value|quantia|montante)/);
  const credito = achar(/^(credito|entrada|receita)/);
  const debito = achar(/^(debito|saida|despesa)/);
  if (data < 0 || (valor < 0 && credito < 0 && debito < 0)) return null;

  let descricao = achar(/(descricao|historico|title|titulo|estabelecimento|memo|detalhe|lancamento|nome|name|transacao|origem)/);
  if (descricao === data || descricao === valor) descricao = -1;
  if (descricao < 0) descricao = nomes.findIndex((_, i) => ![data, valor, credito, debito].includes(i));
  if (descricao < 0) return null;
  return { data, descricao, valor, credito, debito };
}

function lerCsv(texto: string): ResultadoLeitura {
  const avisos: string[] = [];
  const brutas = texto.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const vazio = (aviso: string): ResultadoLeitura => ({ formato: "csv", linhas: [], avisos: [aviso] });
  if (brutas.length < 2) return vazio("O arquivo está vazio ou só tem o cabeçalho.");

  const delimitador = detectarDelimitador(brutas.slice(0, 5));
  const tabela = brutas.map((l) => dividirLinha(l, delimitador));

  // O cabeçalho nem sempre é a 1ª linha (alguns bancos põem o nome da conta antes).
  let indiceCabecalho = -1;
  let mapa: MapaDeColunas | null = null;
  for (let i = 0; i < Math.min(10, tabela.length - 1) && !mapa; i++) {
    mapa = mapearColunas(tabela[i]);
    if (mapa) indiceCabecalho = i;
  }
  if (!mapa) return vazio("Não reconheci as colunas. O arquivo precisa ter data, descrição e valor (ou crédito e débito).");

  const sem: (Omit<LinhaImportada, "chave">)[] = [];
  let ignoradas = 0;
  for (const celulas of tabela.slice(indiceCabecalho + 1)) {
    const data = parseData(celulas[mapa.data]);
    const valor =
      mapa.valor >= 0
        ? parseNumeroBR(celulas[mapa.valor])
        : Math.abs(parseNumeroBR(celulas[mapa.credito]) ?? 0) - Math.abs(parseNumeroBR(celulas[mapa.debito]) ?? 0);
    if (!data || !valorAceito(valor)) {
      ignoradas += 1;
      continue;
    }
    const descricao = limparTexto(celulas[mapa.descricao] ?? "") || "Lançamento do extrato";
    sem.push({ data, descricao, valor: Math.abs(emCentavos(valor)), tipo: valor < 0 ? "Despesa" : "Receita" });
  }
  if (ignoradas > 0) avisos.push(`${ignoradas} ${ignoradas === 1 ? "linha foi ignorada" : "linhas foram ignoradas"} (sem data ou valor, como totais e saldos).`);
  // Fatura de cartão costuma trazer as compras como positivas: tudo viraria receita.
  if (sem.length > 0 && sem.every((l) => l.tipo === "Receita")) {
    avisos.push("Todos os valores vieram positivos. Se são gastos de cartão, use \"Inverter receitas e despesas\".");
  }
  const chaves = chaveDeConteudo(sem);
  return { formato: "csv", linhas: sem.map((l, i) => ({ ...l, chave: `csv:${chaves[i]}`.slice(0, 200) })), avisos };
}

// ── Entrada única ───────────────────────────────────────────────

export function lerExtrato(texto: string): ResultadoLeitura {
  const resultado = /<OFX>|OFXHEADER|<STMTTRN>/i.test(texto) ? lerOfx(texto) : lerCsv(texto);
  if (resultado.linhas.length > MAX_LINHAS) {
    return {
      ...resultado,
      linhas: resultado.linhas.slice(0, MAX_LINHAS),
      avisos: [...resultado.avisos, `O arquivo tem mais de ${MAX_LINHAS} linhas: só as primeiras ${MAX_LINHAS} foram lidas. Importe por períodos menores.`],
    };
  }
  if (resultado.linhas.length === 0 && resultado.avisos.length === 0) {
    resultado.avisos.push("Não encontrei lançamentos neste arquivo.");
  }
  return resultado;
}

// "Inverter": o CSV de cartão de crédito costuma trazer gastos positivos. A chave não muda (é a mesma linha).
export function inverterTipos(linhas: LinhaImportada[]): LinhaImportada[] {
  return linhas.map((l) => ({ ...l, tipo: l.tipo === "Despesa" ? "Receita" : "Despesa" }));
}

export function resumirLinhas(linhas: Pick<LinhaImportada, "data" | "valor" | "tipo">[]) {
  const datas = linhas.map((l) => l.data).sort();
  const soma = (tipo: TipoImportado) => emCentavos(linhas.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0));
  return {
    de: datas[0] ?? null,
    ate: datas[datas.length - 1] ?? null,
    despesas: linhas.filter((l) => l.tipo === "Despesa").length,
    receitas: linhas.filter((l) => l.tipo === "Receita").length,
    totalDespesas: soma("Despesa"),
    totalReceitas: soma("Receita"),
  };
}
