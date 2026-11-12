import { describe, expect, it } from "vitest";
import { consultarCodigoBarras, extrairDadosNFCe } from "./cupom";

describe("extrairDadosNFCe", () => {
  it("decodifica chave de acesso direta de 44 dígitos", () => {
    // 35 = SP
    const chave = "35261100000000000191650010000123451000123456";
    const res = extrairDadosNFCe(chave);
    expect(res.valido).toBe(true);
    expect(res.chaveAcesso).toBe(chave);
    expect(res.estado).toBe("SP");
  });

  it("decodifica URL de QR Code com parâmetro p contendo chave e valor", () => {
    // 41 = PR
    const url =
      "http://www.fazenda.pr.gov.br/nfce/qrcode?p=41261100000000000191650010000123451000123456|2|1|1|158.45|31.69|123456|token";
    const res = extrairDadosNFCe(url);
    expect(res.valido).toBe(true);
    expect(res.chaveAcesso).toBe("41261100000000000191650010000123451000123456");
    expect(res.estado).toBe("PR");
    expect(res.valorTotal).toBe(158.45);
  });

  it("decodifica URL da SEFAZ-SP com chave no parâmetro p", () => {
    const url =
      "https://www.nfce.fazenda.sp.gov.br/qrcode?p=35261114200166000187650010000987651000987654|2|1|01|284.90|56.98";
    const res = extrairDadosNFCe(url);
    expect(res.valido).toBe(true);
    expect(res.chaveAcesso).toBe("35261114200166000187650010000987651000987654");
    expect(res.estado).toBe("SP");
    expect(res.valorTotal).toBe(284.9);
  });

  it("retorna invalido para strings vazias ou URLs sem parâmetros", () => {
    expect(extrairDadosNFCe("").valido).toBe(false);
    expect(extrairDadosNFCe("não é uma url nem chave").valido).toBe(false);
    expect(extrairDadosNFCe("https://google.com").valido).toBe(false);
  });
});

describe("consultarCodigoBarras", () => {
  it("prioriza a memória da família quando o código já foi cadastrado", async () => {
    const memoria = new Map([["7891000100103", "Leite Integral Ninho"]]);
    const res = await consultarCodigoBarras("7891000100103", memoria);
    expect(res.encontrado).toBe(true);
    expect(res.nome).toBe("Leite Integral Ninho");
    expect(res.origem).toBe("familia");
  });

  it("rejeita códigos com tamanho inválido", async () => {
    const res = await consultarCodigoBarras("123");
    expect(res.encontrado).toBe(false);
    expect(res.origem).toBe("desconhecido");
  });
});
