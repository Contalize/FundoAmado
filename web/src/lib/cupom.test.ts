import { describe, expect, it } from "vitest";
import { extrairDadosNFCe } from "./cupom";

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

  it("QR da versão 1: lê o total do parâmetro vNF", () => {
    const v1 =
      "https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx?chNFe=43261112345678000190650010000012341000012345&nVersao=100&tpAmb=1&vNF=142.80&vICMS=0.00&cHashQRCode=ABC";
    const res = extrairDadosNFCe(v1);
    expect(res.chaveAcesso).toBe("43261112345678000190650010000012341000012345");
    expect(res.valorTotal).toBe(142.8);
    expect(extrairDadosNFCe(v1.replace("vNF=142.80", "vNF=abc")).valorTotal).toBeUndefined();
  });

  it("chave de 44 caracteres que não são dígitos não vale como chave", () => {
    const falsa = "https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx?chNFe=" + "A".repeat(44) + "&vNF=10.00";
    expect(extrairDadosNFCe(falsa).chaveAcesso).toBeUndefined();
  });

  it("QR da versão 2 (online) não traz o total: sem valorTotal", () => {
    const v2 =
      "https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica/Paginas/ConsultaQRCode.aspx?p=35261112345678000190650010000012341000012345|2|1|1|ABCDEF0123456789ABCDEF0123456789ABCDEF01";
    expect(extrairDadosNFCe(v2)).toMatchObject({ valido: true, valorTotal: undefined });
  });

  it("retorna invalido para strings vazias ou URLs sem parâmetros", () => {
    expect(extrairDadosNFCe("").valido).toBe(false);
    expect(extrairDadosNFCe("não é uma url nem chave").valido).toBe(false);
    expect(extrairDadosNFCe("https://google.com").valido).toBe(false);
  });
});
