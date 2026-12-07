import { describe, expect, it } from "vitest";
import {
  contaSugerida,
  contasDoHistorico,
  contasQueServem,
  previaDoParcelamento,
  regraDaForma,
} from "./lancamento-rapido";

describe("regraDaForma", () => {
  it("crédito em gasto sai do cartão e parcela; o resto sai de uma conta", () => {
    expect(regraDaForma("Crédito", "Despesa")).toEqual({ origem: "cartao", podeAgendar: false, podeRepetir: false, podeParcelar: true });
    for (const forma of ["Pix", "Débito", "Dinheiro", "TED"]) {
      expect(regraDaForma(forma, "Despesa")).toEqual({ origem: "conta", podeAgendar: false, podeRepetir: false, podeParcelar: false });
    }
  });

  it("boleto agenda; débito automático repete; nada disso em receita", () => {
    expect(regraDaForma("Boleto", "Despesa").podeAgendar).toBe(true);
    expect(regraDaForma("Débito Automático", "Despesa")).toMatchObject({ origem: "conta", podeRepetir: true });
    // "Débito" sozinho não é automático.
    expect(regraDaForma("Débito", "Despesa").podeRepetir).toBe(false);
    expect(regraDaForma("Boleto", "Receita")).toMatchObject({ origem: "conta", podeAgendar: false });
    expect(regraDaForma("Crédito", "Receita")).toMatchObject({ origem: "conta", podeParcelar: false });
  });
});

describe("contasQueServem", () => {
  const contas = [
    { id: "casal", resp_type: "casal" as const },
    { id: "minha", resp_type: "member" as const },
  ];

  it("avulso segue o banco: pessoal serve aos dois; a do casal só ao casal", () => {
    expect(contasQueServem(contas, "member", false).map((c) => c.id)).toEqual(["minha"]);
    expect(contasQueServem(contas, "casal", false).map((c) => c.id)).toEqual(["casal", "minha"]);
  });

  it("fixo: do casal só em conta do casal; pessoal só em conta pessoal", () => {
    expect(contasQueServem(contas, "casal", true).map((c) => c.id)).toEqual(["casal"]);
    expect(contasQueServem(contas, "member", true).map((c) => c.id)).toEqual(["minha"]);
  });
});

describe("contasDoHistorico e contaSugerida", () => {
  const historico = [
    { forma_pagamento_id: "pix", conta_id: "nubank", cartao_id: null },
    { forma_pagamento_id: "credito", conta_id: null, cartao_id: "visa" },
    { forma_pagamento_id: "pix", conta_id: "itau", cartao_id: null },
    { forma_pagamento_id: "debito", conta_id: null, cartao_id: null },
  ];

  it("a conta mais recente de cada forma e o último cartão", () => {
    expect(contasDoHistorico(historico)).toEqual({ porForma: { pix: "nubank" }, cartao: "visa" });
  });

  const contas = [
    { id: "nubank", resp_type: "member" as const, tipo: "corrente" as const },
    { id: "itau", resp_type: "member" as const, tipo: "corrente" as const },
    { id: "bolso", resp_type: "member" as const, tipo: "carteira" as const },
  ];
  const { porForma } = contasDoHistorico(historico);

  it("Pix volta na conta de sempre; dinheiro, na carteira; sem pista, nenhuma", () => {
    expect(contaSugerida({ contas, formaId: "pix", formaNome: "Pix", porForma })).toBe("nubank");
    expect(contaSugerida({ contas, formaId: "din", formaNome: "Dinheiro", porForma })).toBe("bolso");
    expect(contaSugerida({ contas, formaId: "debito", formaNome: "Débito", porForma })).toBe("");
  });

  it("conta do histórico que não serve mais (outro escopo, arquivada) não é sugerida; uma conta só, ela", () => {
    const soItau = [contas[1]];
    expect(contaSugerida({ contas: soItau, formaId: "pix", formaNome: "Pix", porForma })).toBe("itau");
    expect(contaSugerida({ contas: [], formaId: "pix", formaNome: "Pix", porForma })).toBe("");
  });
});

describe("previaDoParcelamento", () => {
  it("as parcelas fecham o total em centavos e caem em faturas seguidas", () => {
    const previa = previaDoParcelamento({ total: 100, parcelas: 3, hoje: "2026-12-07", primeiraFatura: "2027-01-10", diaVencimento: 10 });
    expect(previa).toEqual([
      { valor: 33.33, vencimento: "2027-01-10" },
      { valor: 33.33, vencimento: "2027-02-10" },
      { valor: 33.34, vencimento: "2027-03-10" },
    ]);
    expect(previa.reduce((s, p) => s + Math.round(p.valor * 100), 0)).toBe(10000);
  });
});
