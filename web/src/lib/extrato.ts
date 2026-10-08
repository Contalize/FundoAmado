// Leitura de extratos bancários (OFX e CSV) para a importação de lançamentos.
// Funções puras: recebem o texto do arquivo e devolvem transações normalizadas + o que foi
// ignorado (com o motivo). Categoria, responsável e o que gravar ficam com quem chama.

export interface TransacaoExtrato {
  // Identificador estável: importar o mesmo arquivo de novo gera as mesmas chaves, então dá
  // pra pular o que já entrou. OFX usa o FITID do banco; CSV não tem id e usa data+valor+
  // descrição (+ nº da ocorrência, pra duas compras idênticas no mesmo dia não colidirem).
  chave: string;
  data: string; // YYYY-MM-DD
  descricao: string;
  // Com sinal: negativo = saída (Despesa), positivo = entrada (Receita).
  valor: number;
}

export interface LinhaIgnorada {
  linha: number; // CSV: nº do registro no arquivo; OFX: nº da transação
  motivo: string;
}

export interface ResultadoExtrato {
  formato: "ofx" | "csv";
  transacoes: TransacaoExtrato[];
  ignoradas: LinhaIgnorada[];
}

export interface OpcoesExtrato {
  // Fatura de cartão: muitos emissores trazem a compra como valor positivo.
  inverterSinal?: boolean;
}

const duasCasas = (n: number) => Math.round(n * 100) / 100;
const semAcento = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const compactar = (s: string) => s.replace(/\s+/g, " ").trim();

// OFX 1.x costuma vir em Windows-1252 (cabeçalho CHARSET:1252) e CSV de banco também; UTF-8
// estrito primeiro, e só se falhar cai pra Windows-1252 (senão "ç" vira "�").
export function decodificarExtrato(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

// "R$ 1.234,56" · "-1234.56" · "(123,45)" · "123,45-" → número; vazio/ilegível → null.
export function parseValorBR(bruto: string): number | null {
  let s = bruto.trim();
  if (!s) return null;
  let negativo = false;
  if (/^\(.*\)$/.test(s)) {
    negativo = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith("-")) {
    negativo = true;
    s = s.slice(0, -1);
  }
  s = s.replace(/R\$|\s/g, "");
  if (s.startsWith("-")) {
    negativo = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (!/^\d[\d.,]*$/.test(s)) return null;

  const ponto = s.lastIndexOf(".");
  const virgula = s.lastIndexOf(",");
  let normal: string;
  if (ponto >= 0 && virgula >= 0) {
    // os dois aparecem: o que vem por último é o decimal
    normal = virgula > ponto ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (virgula >= 0) {
    normal = (s.match(/,/g) ?? []).length === 1 ? s.replace(",", ".") : s.replace(/,/g, "");
  } else if (ponto >= 0) {
    // "1.234" / "1.234.567" (grupos de 3) é milhar em pt-BR; "12.5" / "12.50" é decimal
    normal = /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "") : s;
  } else {
    normal = s;
  }
  const n = Number(normal);
  if (!Number.isFinite(n)) return null;
  return n === 0 ? 0 : negativo ? -n : n;
}

// dd/mm/aaaa · dd-mm-aa · aaaa-mm-dd (com ou sem hora depois) → YYYY-MM-DD; inválida → null.
export function parseDataBR(bruto: string): string | null {
  const s = bruto.trim();
  let ano: string, mes: string, dia: string;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D.*)?$/.exec(s);
  const br = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:\D.*)?$/.exec(s);
  if (iso) {
    [, ano, mes, dia] = iso;
  } else if (br) {
    [, dia, mes, ano] = br;
    if (ano.length === 2) ano = `20${ano}`;
  } else {
    return null;
  }
  const d = new Date(Date.UTC(Number(ano), Number(mes) - 1, Number(dia)));
  const existe =
    d.getUTCFullYear() === Number(ano) &&
    d.getUTCMonth() === Number(mes) - 1 &&
    d.getUTCDate() === Number(dia);
  return existe ? `${ano}-${mes.padStart(2, "0")}-${dia.padStart(2, "0")}` : null;
}

// Sem id do banco: contador por (data|valor|descrição) mantém as chaves estáveis entre importações.
function chavesPorConteudo(
  itens: Omit<TransacaoExtrato, "chave">[],
  prefixo: string,
): TransacaoExtrato[] {
  const vistos = new Map<string, number>();
  return itens.map((t) => {
    // valor absoluto: a chave não pode mudar se o usuário alternar "inverter sinal"
    const base = `${t.data}|${Math.abs(t.valor).toFixed(2)}|${t.descricao}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    return { ...t, chave: `${prefixo}:${base}#${n}` };
  });
}

// ── OFX ─────────────────────────────────────────────────────────────────────
// Funciona para SGML (OFX 1.x, sem tag de fechamento: o valor vai até a próxima "<" ou quebra
// de linha) e para XML (OFX 2.x, com fechamento) — o mesmo regex serve para os dois.
const entidades = (s: string) =>
  s
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/gi, "&");

export function lerOfx(texto: string, { inverterSinal = false }: OpcoesExtrato = {}): ResultadoExtrato {
  const conta = /<ACCTID>\s*([^<\r\n]+)/i.exec(texto)?.[1].trim() ?? "";
  const ignoradas: LinhaIgnorada[] = [];
  const comId: TransacaoExtrato[] = [];
  const semId: Omit<TransacaoExtrato, "chave">[] = [];

  texto
    .split(/<STMTTRN>/i)
    .slice(1)
    .forEach((bloco, i) => {
      const tag = (nome: string) =>
        entidades(new RegExp(`<${nome}>\\s*([^<\\r\\n]*)`, "i").exec(bloco)?.[1] ?? "").trim();

      const dt = /^(\d{4})(\d{2})(\d{2})/.exec(tag("DTPOSTED"));
      const data = dt ? parseDataBR(`${dt[1]}-${dt[2]}-${dt[3]}`) : null;
      if (!data) return void ignoradas.push({ linha: i + 1, motivo: "data (DTPOSTED) ausente ou inválida" });

      const bruto = parseValorBR(tag("TRNAMT"));
      if (bruto === null || bruto === 0) {
        return void ignoradas.push({ linha: i + 1, motivo: "valor (TRNAMT) ausente, inválido ou zero" });
      }

      const valor = duasCasas(inverterSinal ? -bruto : bruto);
      const descricao = compactar(tag("MEMO") || tag("NAME")) || "(sem descrição)";
      const fitid = tag("FITID");
      if (fitid) comId.push({ chave: `ofx:${conta}:${fitid}`, data, descricao, valor });
      else semId.push({ data, descricao, valor });
    });

  return {
    formato: "ofx",
    transacoes: [...comId, ...chavesPorConteudo(semId, `ofx:${conta}`)],
    ignoradas,
  };
}

// ── CSV ─────────────────────────────────────────────────────────────────────
// Cada banco exporta de um jeito: delimitador, colunas, data e sinal variam. Aqui só se
// reconhece cabeçalho + colunas por nome; o que não bater volta em `ignoradas` para a tela
// mostrar (e, mais tarde, deixar mapear à mão).
function detectarDelimitador(texto: string): string {
  const amostra = texto.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10);
  let melhor = ";";
  let maior = 0;
  // empate favorece ";" (CSV pt-BR usa vírgula decimal, então "," aparece nos valores)
  for (const d of [";", "\t", ","]) {
    const total = amostra.reduce((s, l) => s + (l.replace(/"[^"]*"/g, "").split(d).length - 1), 0);
    if (total > maior) {
      melhor = d;
      maior = total;
    }
  }
  return melhor;
}

function registrosCsv(texto: string, delim: string): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = "";
  let aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) {
      if (c !== '"') campo += c;
      else if (texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else aspas = false;
    } else if (c === '"') {
      aspas = true;
    } else if (c === delim) {
      linha.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && texto[i + 1] === "\n") i++;
      linha.push(campo);
      linhas.push(linha);
      linha = [];
      campo = "";
    } else {
      campo += c;
    }
  }
  if (campo !== "" || linha.length) {
    linha.push(campo);
    linhas.push(linha);
  }
  return linhas;
}

type Papel = "data" | "descricao" | "valor" | "debito" | "credito";

// A ordem importa: "Saldo" e "Data lançamento" não podem cair em valor/descrição.
function papelDaColuna(rotulo: string): Papel | "saldo" | null {
  const r = semAcento(rotulo);
  if (/saldo|balance/.test(r)) return "saldo";
  if (/^(data|date)\b|\bdata\b/.test(r)) return "data";
  if (/debito|debit|saida/.test(r)) return "debito";
  if (/credito|credit|entrada/.test(r)) return "credito";
  if (/valor|amount|quantia|montante/.test(r)) return "valor";
  if (/descri|historic|lancamento|estabelecimento|title|titulo|memo|detalhe|beneficiario/.test(r)) {
    return "descricao";
  }
  return null;
}

export function lerCsv(texto: string, { inverterSinal = false }: OpcoesExtrato = {}): ResultadoExtrato {
  const registros = registrosCsv(texto.replace(/^﻿/, ""), detectarDelimitador(texto));

  // Alguns bancos põem linhas de título antes do cabeçalho: procura nas primeiras 30.
  let cab = -1;
  let col: Partial<Record<Papel, number>> = {};
  for (let i = 0; i < Math.min(registros.length, 30) && cab < 0; i++) {
    const achadas: Partial<Record<Papel, number>> = {};
    registros[i].forEach((rotulo, j) => {
      const p = papelDaColuna(rotulo);
      if (p && p !== "saldo" && achadas[p] === undefined) achadas[p] = j;
    });
    const temValor = achadas.valor !== undefined || achadas.debito !== undefined || achadas.credito !== undefined;
    if (achadas.data !== undefined && temValor) {
      cab = i;
      col = achadas;
    }
  }
  if (cab < 0) {
    return {
      formato: "csv",
      transacoes: [],
      ignoradas: [{ linha: 1, motivo: "cabeçalho não reconhecido (esperava colunas de data e valor)" }],
    };
  }

  const ignoradas: LinhaIgnorada[] = [];
  const itens: Omit<TransacaoExtrato, "chave">[] = [];
  registros.slice(cab + 1).forEach((cel, k) => {
    const linha = cab + k + 2;
    if (cel.every((c) => !c.trim())) return;

    const data = parseDataBR(cel[col.data!] ?? "");
    if (!data) return void ignoradas.push({ linha, motivo: "sem data válida" });

    let valor: number | null;
    if (col.valor !== undefined) {
      valor = parseValorBR(cel[col.valor] ?? "");
    } else {
      const deb = parseValorBR(cel[col.debito ?? -1] ?? "") ?? 0;
      const cred = parseValorBR(cel[col.credito ?? -1] ?? "") ?? 0;
      valor = cred - Math.abs(deb);
    }
    if (valor === null || valor === 0) return void ignoradas.push({ linha, motivo: "valor ausente, inválido ou zero" });

    const descricao = compactar(cel[col.descricao ?? -1] ?? "") || "(sem descrição)";
    itens.push({ data, descricao, valor: duasCasas(inverterSinal ? -valor : valor) });
  });

  return { formato: "csv", transacoes: chavesPorConteudo(itens, "csv"), ignoradas };
}

export function lerExtrato(texto: string, opcoes: OpcoesExtrato = {}): ResultadoExtrato {
  return /<OFX>|OFXHEADER:/i.test(texto) ? lerOfx(texto, opcoes) : lerCsv(texto, opcoes);
}
