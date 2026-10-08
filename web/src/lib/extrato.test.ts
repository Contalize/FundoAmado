import { describe, expect, it } from "vitest";
import {
  decodificarExtrato,
  lerCsv,
  lerExtrato,
  lerOfx,
  parseDataBR,
  parseValorBR,
} from "./extrato";

// Fixtures SINTÉTICAS: imitam a estrutura típica de OFX/CSV de bancos brasileiros, não são
// extratos reais. Validar com arquivos do casal antes de confiar em um banco específico.

describe("parseValorBR", () => {
  it("lê formatos brasileiros e internacionais", () => {
    expect(parseValorBR("R$ 1.234,56")).toBe(1234.56);
    expect(parseValorBR("-1.234,56")).toBe(-1234.56);
    expect(parseValorBR("1234.56")).toBe(1234.56);
    expect(parseValorBR("1,234.56")).toBe(1234.56);
    expect(parseValorBR("12,5")).toBe(12.5);
    expect(parseValorBR("(123,45)")).toBe(-123.45);
    expect(parseValorBR("123,45-")).toBe(-123.45);
    expect(parseValorBR("+10,00")).toBe(10);
  });

  it("'1.234' é milhar (pt-BR); '12.5' é decimal", () => {
    expect(parseValorBR("1.234")).toBe(1234);
    expect(parseValorBR("1.234.567")).toBe(1234567);
    expect(parseValorBR("12.5")).toBe(12.5);
  });

  it("vazio, texto e lixo viram null (nunca NaN)", () => {
    expect(parseValorBR("")).toBeNull();
    expect(parseValorBR("   ")).toBeNull();
    expect(parseValorBR("abc")).toBeNull();
    expect(parseValorBR("12,34,56x")).toBeNull();
  });
});

describe("parseDataBR", () => {
  it("converte os formatos comuns pra YYYY-MM-DD", () => {
    expect(parseDataBR("05/10/2026")).toBe("2026-10-05");
    expect(parseDataBR("5/1/26")).toBe("2026-01-05");
    expect(parseDataBR("05-10-2026")).toBe("2026-10-05");
    expect(parseDataBR("2026-10-05")).toBe("2026-10-05");
    expect(parseDataBR("2026-10-05T12:30:00")).toBe("2026-10-05");
    expect(parseDataBR("05/10/2026 14:30")).toBe("2026-10-05");
  });

  it("rejeita data impossível ou ilegível", () => {
    expect(parseDataBR("31/02/2026")).toBeNull();
    expect(parseDataBR("13/13/2026")).toBeNull();
    expect(parseDataBR("ontem")).toBeNull();
    expect(parseDataBR("")).toBeNull();
  });
});

describe("decodificarExtrato", () => {
  it("UTF-8 passa direto", () => {
    expect(decodificarExtrato(new TextEncoder().encode("Pagamento ção"))).toBe("Pagamento ção");
  });

  it("cai pra Windows-1252 quando não é UTF-8 válido", () => {
    // "ção" em Windows-1252: ç=0xE7 ã=0xE3 o=0x6F
    expect(decodificarExtrato(new Uint8Array([0x50, 0xe7, 0xe3, 0x6f]))).toBe("Pção");
  });
});

const OFX_SGML = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:USASCII
CHARSET:1252

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>0001<ACCTID>12345-6</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261005120000[-3:BRT]
<TRNAMT>-45.90
<FITID>ABC001
<MEMO>Compra Mercado &amp; Cia
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261006
<TRNAMT>1500,00
<FITID>ABC002
<NAME>PIX RECEBIDO
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261007
<TRNAMT>0.00
<FITID>ABC003
<MEMO>Tarifa zerada
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>
<TRNAMT>-10.00
<FITID>ABC004
<MEMO>Sem data
</STMTTRN>
</BANKTRANLIST>
<LEDGERBAL><BALAMT>1000.00<DTASOF>20261007</LEDGERBAL>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`;

describe("lerOfx", () => {
  it("lê OFX SGML: data, valor com sinal, descrição e chave pelo FITID", () => {
    const r = lerOfx(OFX_SGML);
    expect(r.formato).toBe("ofx");
    expect(r.transacoes).toEqual([
      { chave: "ofx:12345-6:ABC001", data: "2026-10-05", descricao: "Compra Mercado & Cia", valor: -45.9 },
      { chave: "ofx:12345-6:ABC002", data: "2026-10-06", descricao: "PIX RECEBIDO", valor: 1500 },
    ]);
  });

  it("ignora transação sem data ou com valor zero, dizendo o motivo", () => {
    const r = lerOfx(OFX_SGML);
    expect(r.ignoradas.map((i) => i.linha)).toEqual([3, 4]);
    expect(r.ignoradas[0].motivo).toMatch(/valor/);
    expect(r.ignoradas[1].motivo).toMatch(/data/);
  });

  it("lê OFX em XML (com tags de fechamento)", () => {
    const xml = `<OFX><ACCTID>9</ACCTID><STMTTRN><DTPOSTED>20260102</DTPOSTED><TRNAMT>-5.50</TRNAMT><FITID>X1</FITID><MEMO>Café</MEMO></STMTTRN></OFX>`;
    expect(lerOfx(xml).transacoes).toEqual([
      { chave: "ofx:9:X1", data: "2026-01-02", descricao: "Café", valor: -5.5 },
    ]);
  });

  it("sem FITID, gera chave por conteúdo e duas iguais não colidem", () => {
    const sem = `<OFX><ACCTID>9</ACCTID>
<STMTTRN><DTPOSTED>20260102<TRNAMT>-5.50<MEMO>Café</STMTTRN>
<STMTTRN><DTPOSTED>20260102<TRNAMT>-5.50<MEMO>Café</STMTTRN></OFX>`;
    const chaves = lerOfx(sem).transacoes.map((t) => t.chave);
    expect(new Set(chaves).size).toBe(2);
  });

  it("inverterSinal troca entrada e saída", () => {
    expect(lerOfx(OFX_SGML, { inverterSinal: true }).transacoes[0].valor).toBe(45.9);
  });
});

describe("lerCsv", () => {
  it("lê CSV com ';', vírgula decimal, BOM e linhas de título antes do cabeçalho", () => {
    const csv = [
      "﻿Extrato de conta corrente",
      "Período: 01/10/2026 a 31/10/2026",
      "",
      "Data;Histórico;Valor;Saldo",
      "05/10/2026;Compra Mercado;-45,90;1.000,00",
      "06/10/2026;Pix recebido;1.500,00;2.454,10",
      "Saldo final;;;2.454,10",
    ].join("\n");
    const r = lerCsv(csv);
    expect(r.formato).toBe("csv");
    expect(r.transacoes.map((t) => [t.data, t.descricao, t.valor])).toEqual([
      ["2026-10-05", "Compra Mercado", -45.9],
      ["2026-10-06", "Pix recebido", 1500],
    ]);
    expect(r.ignoradas).toEqual([{ linha: 7, motivo: "sem data válida" }]);
  });

  it("lê CSV com ',' e campos entre aspas (valor com vírgula decimal)", () => {
    const csv = [
      'date,title,amount',
      '2026-10-05,"Restaurante, Centro","89.90"',
      '2026-10-06,Estorno,-20.00',
    ].join("\r\n");
    const r = lerCsv(csv);
    expect(r.transacoes.map((t) => [t.descricao, t.valor])).toEqual([
      ["Restaurante, Centro", 89.9],
      ["Estorno", -20],
    ]);
  });

  it("fatura de cartão com compra positiva: inverterSinal vira despesa", () => {
    const csv = "date,title,amount\n2026-10-05,Loja,89.90";
    expect(lerCsv(csv).transacoes[0].valor).toBe(89.9);
    expect(lerCsv(csv, { inverterSinal: true }).transacoes[0].valor).toBe(-89.9);
  });

  it("colunas separadas de débito e crédito", () => {
    const csv = [
      "Data;Descrição;Débito;Crédito",
      "05/10/2026;Aluguel;1.200,00;",
      "06/10/2026;Salário;;3.000,00",
    ].join("\n");
    expect(lerCsv(csv).transacoes.map((t) => t.valor)).toEqual([-1200, 3000]);
  });

  it("compras idênticas no mesmo dia ganham chaves distintas e estáveis", () => {
    const csv = "Data;Descrição;Valor\n05/10/2026;Café;-5,00\n05/10/2026;Café;-5,00";
    const a = lerCsv(csv).transacoes.map((t) => t.chave);
    const b = lerCsv(csv).transacoes.map((t) => t.chave);
    expect(new Set(a).size).toBe(2);
    expect(a).toEqual(b);
  });

  it("a chave não muda ao inverter o sinal (reimportar não duplica)", () => {
    const csv = "date,title,amount\n2026-10-05,Loja,89.90";
    expect(lerCsv(csv).transacoes[0].chave).toBe(lerCsv(csv, { inverterSinal: true }).transacoes[0].chave);
  });

  it("sem cabeçalho reconhecível devolve vazio e explica", () => {
    const r = lerCsv("foo;bar\n1;2");
    expect(r.transacoes).toEqual([]);
    expect(r.ignoradas[0].motivo).toMatch(/cabeçalho/);
  });
});

describe("lerExtrato", () => {
  it("escolhe o leitor pelo conteúdo", () => {
    expect(lerExtrato(OFX_SGML).formato).toBe("ofx");
    expect(lerExtrato("Data;Descrição;Valor\n05/10/2026;Café;-5,00").formato).toBe("csv");
  });
});
