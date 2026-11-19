import { describe, expect, it } from "vitest";
import {
  decodificarExtrato,
  inverterTipos,
  lerExtrato,
  MAX_LINHAS,
  parseData,
  parseNumeroBR,
  resumirLinhas,
} from "./importar";

describe("parseNumeroBR", () => {
  it.each([
    ["1.234,56", 1234.56],
    ["-R$ 12,30", -12.3],
    ["R$ 1.000,00", 1000],
    ["(12,30)", -12.3],
    ["12,30-", -12.3],
    ["1234.56", 1234.56],
    ["-1234,5", -1234.5],
    ["1.234", 1234], // um ponto + 3 dígitos é milhar
    ["1.234.567", 1234567],
    ["0.500", 0.5],
    ["12.5", 12.5],
    ["+45,00", 45],
    ["7", 7],
  ])("%s → %s", (bruto, esperado) => {
    expect(parseNumeroBR(bruto)).toBe(esperado);
  });

  it.each(["", "abc", "12,3,4", "1 2 x", undefined])("%s não é número", (bruto) => {
    expect(parseNumeroBR(bruto as string | undefined)).toBeNull();
  });
});

describe("parseData", () => {
  it.each([
    ["2026-01-15", "2026-01-15"],
    ["2026-01-15T10:00:00", "2026-01-15"],
    ["15/01/2026", "2026-01-15"],
    ["15-01-2026", "2026-01-15"],
    ["15.01.2026", "2026-01-15"],
    ["15/01/26", "2026-01-15"],
    ["20260115", "2026-01-15"],
    ["20260115120000[-3:BRT]", "2026-01-15"],
  ])("%s → %s", (bruto, esperado) => {
    expect(parseData(bruto)).toBe(esperado);
  });

  it.each(["", "31/02/2026", "32/01/2026", "2026-13-01", "1999-01-01", "ontem", undefined])("%s é inválida", (bruto) => {
    expect(parseData(bruto as string | undefined)).toBeNull();
  });
});

const OFX_V1 = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
CHARSET:1252

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>0260<ACCTID>12345-6<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20260101<DTEND>20260131
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260105120000[-3:BRT]
<TRNAMT>-45.90
<FITID>20260105001
<MEMO>COMPRA   PADARIA SAO &amp; JOAO
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260110
<TRNAMT>3500,00
<FITID>20260110002
<NAME>SALARIO EMPRESA X
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260112
<TRNAMT>0.00
<FITID>20260112003
<MEMO>TARIFA ZERADA
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>sem-data
<TRNAMT>-10.00
<FITID>20260113004
<MEMO>DATA RUIM
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL><BALAMT>1000.00<DTASOF>20260131</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

describe("OFX", () => {
  it("lê o formato SGML: sinal vira tipo, FITID vira chave, zero e data ruim são ignorados", () => {
    const r = lerExtrato(OFX_V1);
    expect(r.formato).toBe("ofx");
    expect(r.linhas).toEqual([
      { data: "2026-01-05", descricao: "COMPRA PADARIA SAO & JOAO", valor: 45.9, tipo: "Despesa", chave: "ofx:12345-6:20260105001" },
      { data: "2026-01-10", descricao: "SALARIO EMPRESA X", valor: 3500, tipo: "Receita", chave: "ofx:12345-6:20260110002" },
    ]);
    expect(r.avisos).toEqual(["2 linhas foram ignoradas (sem data ou sem valor)."]);
  });

  it("lê o formato XML (com tags de fechamento)", () => {
    const xml = `<OFX><BANKTRANLIST><STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260201</DTPOSTED><TRNAMT>-12.50</TRNAMT><FITID>A1</FITID><MEMO>Café</MEMO></STMTTRN></BANKTRANLIST></OFX>`;
    const r = lerExtrato(xml);
    expect(r.linhas).toEqual([{ data: "2026-02-01", descricao: "Café", valor: 12.5, tipo: "Despesa", chave: "ofx::A1" }]);
  });

  it("sem FITID, a chave sai do conteúdo e dois iguais no mesmo dia continuam distintos", () => {
    const duas = `<OFX><STMTTRN><DTPOSTED>20260301<TRNAMT>-6.00<MEMO>CAFE</STMTTRN><STMTTRN><DTPOSTED>20260301<TRNAMT>-6.00<MEMO>CAFE</STMTTRN></OFX>`;
    const r = lerExtrato(duas);
    expect(r.linhas).toHaveLength(2);
    expect(new Set(r.linhas.map((l) => l.chave)).size).toBe(2);
    // importar o mesmo arquivo de novo dá as mesmas chaves
    expect(lerExtrato(duas).linhas.map((l) => l.chave)).toEqual(r.linhas.map((l) => l.chave));
  });

  it("FITID repetido no mesmo arquivo: cada linha ganha a sua chave (#2, #3…)", () => {
    const r = lerExtrato(
      `<OFX><STMTTRN><DTPOSTED>20260301<TRNAMT>-6.00<FITID>X1<MEMO>A</STMTTRN><STMTTRN><DTPOSTED>20260302<TRNAMT>-7.00<FITID>X1<MEMO>B</STMTTRN><STMTTRN><DTPOSTED>20260303<TRNAMT>-8.00<FITID>X1<MEMO>C</STMTTRN></OFX>`,
    );
    expect(r.linhas.map((l) => l.chave)).toEqual(["ofx::X1", "ofx::X1#2", "ofx::X1#3"]);
  });

  it("número em notação estranha ou absurdo vira linha ignorada, nunca valor infinito", () => {
    const r = lerExtrato(
      `<OFX><STMTTRN><DTPOSTED>20260301<TRNAMT>1e308<FITID>1<MEMO>A</STMTTRN><STMTTRN><DTPOSTED>20260301<TRNAMT>0x10<FITID>2<MEMO>B</STMTTRN><STMTTRN><DTPOSTED>20260301<TRNAMT>-99999999999.00<FITID>3<MEMO>C</STMTTRN><STMTTRN><DTPOSTED>20260301<TRNAMT>-1.234,56<FITID>4<MEMO>D</STMTTRN></OFX>`,
    );
    expect(r.linhas.map((l) => [l.descricao, l.valor])).toEqual([["D", 1234.56]]);
    expect(r.avisos[0]).toMatch(/3 linhas foram ignoradas/);
  });

  it("sem descrição usa um texto padrão", () => {
    const r = lerExtrato(`<OFX><STMTTRN><DTPOSTED>20260301<TRNAMT>-6.00<FITID>9</STMTTRN></OFX>`);
    expect(r.linhas[0].descricao).toBe("Lançamento do extrato");
  });
});

describe("CSV", () => {
  it("formato Nubank (vírgula, valores positivos de cartão): avisa e deixa inverter", () => {
    const csv = `date,category,title,amount\n2026-01-03,restaurante,Padaria Central,12.50\n2026-01-04,transporte,Uber *Trip,23.90\n`;
    const r = lerExtrato(csv);
    expect(r.formato).toBe("csv");
    expect(r.linhas.map((l) => [l.data, l.descricao, l.valor, l.tipo])).toEqual([
      ["2026-01-03", "Padaria Central", 12.5, "Receita"],
      ["2026-01-04", "Uber *Trip", 23.9, "Receita"],
    ]);
    expect(r.avisos.join(" ")).toMatch(/Inverter/);
    expect(inverterTipos(r.linhas).map((l) => l.tipo)).toEqual(["Despesa", "Despesa"]);
    expect(inverterTipos(r.linhas).map((l) => l.chave)).toEqual(r.linhas.map((l) => l.chave));
  });

  it("formato de conta corrente (ponto e vírgula, vírgula decimal, milhar com ponto, BOM)", () => {
    const csv = `﻿Data;Histórico;Valor\n05/01/2026;COMPRA MERCADO;-1.234,56\n10/01/2026;SALARIO;5.000,00\n`;
    const r = lerExtrato(csv);
    expect(r.linhas.map((l) => [l.data, l.descricao, l.valor, l.tipo])).toEqual([
      ["2026-01-05", "COMPRA MERCADO", 1234.56, "Despesa"],
      ["2026-01-10", "SALARIO", 5000, "Receita"],
    ]);
    expect(r.avisos).toEqual([]);
  });

  it("o tipo vem da COLUNA (débito/crédito), não do sinal que o banco escreveu nela", () => {
    const csv = `Data;Descrição;Débito;Crédito\n05/01/2026;Luz;-150,00;\n06/01/2026;Pix recebido;;-80,00\n`;
    const r = lerExtrato(csv);
    expect(r.linhas.map((l) => [l.descricao, l.valor, l.tipo])).toEqual([
      ["Luz", 150, "Despesa"],
      ["Pix recebido", 80, "Receita"],
    ]);
  });

  it("colunas separadas de crédito e débito", () => {
    const csv = `Data;Descrição;Débito;Crédito\n05/01/2026;Luz;150,00;\n06/01/2026;Pix recebido;;80,00\n`;
    const r = lerExtrato(csv);
    expect(r.linhas.map((l) => [l.descricao, l.valor, l.tipo])).toEqual([
      ["Luz", 150, "Despesa"],
      ["Pix recebido", 80, "Receita"],
    ]);
  });

  it("campo entre aspas com o delimitador dentro; cabeçalho que não está na 1ª linha; totais ignorados", () => {
    const csv = `Conta: 12345\nExtrato de janeiro\nData;Lançamento;Valor\n05/01/2026;"Padaria; Centro";-12,50\nSaldo final;;1.000,00\n`;
    const r = lerExtrato(csv);
    expect(r.linhas.map((l) => [l.descricao, l.valor])).toEqual([["Padaria; Centro", 12.5]]);
    expect(r.avisos.join(" ")).toMatch(/1 linha foi ignorada/);
  });

  it("não reconhece as colunas → explica em vez de importar lixo", () => {
    const r = lerExtrato(`a;b;c\n1;2;3\n`);
    expect(r.linhas).toEqual([]);
    expect(r.avisos[0]).toMatch(/Não reconheci as colunas/);
  });

  it("arquivo vazio ou só cabeçalho", () => {
    expect(lerExtrato("").avisos[0]).toMatch(/vazio/);
    expect(lerExtrato("Data;Descrição;Valor\n").avisos[0]).toMatch(/vazio/);
  });

  it("duas compras iguais no mesmo dia têm chaves diferentes", () => {
    const r = lerExtrato(`Data;Descrição;Valor\n05/01/2026;Café;-6,00\n05/01/2026;Café;-6,00\n`);
    expect(r.linhas).toHaveLength(2);
    expect(r.linhas[0].chave).not.toBe(r.linhas[1].chave);
  });

  it("limita o tamanho do que lê e avisa", () => {
    const linhas = Array.from({ length: MAX_LINHAS + 5 }, (_, i) => `05/01/2026;Item ${i};-1,00`).join("\n");
    const r = lerExtrato(`Data;Descrição;Valor\n${linhas}`);
    expect(r.linhas).toHaveLength(MAX_LINHAS);
    expect(r.avisos.join(" ")).toMatch(/só as primeiras/);
  });

  it("descrição muito longa é cortada em 120 caracteres", () => {
    const r = lerExtrato(`Data;Descrição;Valor\n05/01/2026;${"x".repeat(300)};-1,00`);
    expect(r.linhas[0].descricao).toHaveLength(120);
  });
});

describe("decodificarExtrato", () => {
  it("UTF-8 passa direto", () => {
    expect(decodificarExtrato(new TextEncoder().encode("Café São João").buffer as ArrayBuffer)).toBe("Café São João");
  });

  it("cai para Windows-1252 quando não é UTF-8 válido", () => {
    // "Café" em Windows-1252: o é é o byte 0xE9, inválido como UTF-8
    const bytes = new Uint8Array([0x43, 0x61, 0x66, 0xe9]);
    expect(decodificarExtrato(bytes.buffer as ArrayBuffer)).toBe("Café");
  });
});

describe("resumirLinhas", () => {
  it("período e totais por tipo", () => {
    const r = resumirLinhas([
      { data: "2026-01-10", valor: 100.1, tipo: "Despesa" },
      { data: "2026-01-05", valor: 50.2, tipo: "Despesa" },
      { data: "2026-01-31", valor: 3000, tipo: "Receita" },
    ]);
    expect(r).toEqual({ de: "2026-01-05", ate: "2026-01-31", despesas: 2, receitas: 1, totalDespesas: 150.3, totalReceitas: 3000 });
  });

  it("sem linhas", () => {
    expect(resumirLinhas([])).toMatchObject({ de: null, ate: null, despesas: 0, receitas: 0 });
  });
});
