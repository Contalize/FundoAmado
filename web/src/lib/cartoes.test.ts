import { describe, expect, it } from "vitest";
import {
  faturasAPagar,
  faturasPossiveis,
  fechamentoDaFatura,
  limiteDisponivel,
  situacaoDaFatura,
  vencimentoDaCompra,
  vencimentosDasParcelas,
} from "./cartoes";

describe("vencimentoDaCompra", () => {
  it("fecha 3, vence 10: antes do fechamento cai na fatura deste mês; no dia do fechamento, na seguinte", () => {
    expect(vencimentoDaCompra("2026-11-02", 3, 10)).toBe("2026-11-10");
    expect(vencimentoDaCompra("2026-11-03", 3, 10)).toBe("2026-12-10");
    expect(vencimentoDaCompra("2026-11-20", 3, 10)).toBe("2026-12-10");
  });

  it("fecha 25, vence 5: a fatura vence no mês seguinte ao fechamento", () => {
    expect(vencimentoDaCompra("2026-11-24", 25, 5)).toBe("2026-12-05");
    expect(vencimentoDaCompra("2026-11-25", 25, 5)).toBe("2027-01-05");
  });

  it("vira o ano", () => {
    expect(vencimentoDaCompra("2026-12-28", 20, 1)).toBe("2027-02-01");
    expect(vencimentoDaCompra("2026-12-10", 20, 28)).toBe("2026-12-28");
  });

  it("vencimento 31 em mês curto cai no último dia; fechamento 31 em mês de 30 dias fecha no dia 30", () => {
    expect(vencimentoDaCompra("2027-01-20", 10, 31)).toBe("2027-02-28");
    expect(vencimentoDaCompra("2026-11-30", 31, 10)).toBe("2027-01-10");
    expect(vencimentoDaCompra("2026-11-29", 31, 10)).toBe("2026-12-10");
  });
});

describe("faturasPossiveis", () => {
  it("anterior, a do fechamento e a seguinte, sempre no dia de vencimento do cartão", () => {
    expect(faturasPossiveis("2026-11-20", 3, 10)).toEqual(["2026-11-10", "2026-12-10", "2027-01-10"]);
    expect(faturasPossiveis("2027-02-10", 20, 31)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31"]);
  });
});

describe("vencimentosDasParcelas", () => {
  it("cada parcela na fatura do mês seguinte, voltando ao dia 31 depois de fevereiro", () => {
    expect(vencimentosDasParcelas("2027-02-28", 3, 31)).toEqual(["2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(vencimentosDasParcelas("2026-12-10", 2, 10)).toEqual(["2026-12-10", "2027-01-10"]);
  });
});

describe("fechamentoDaFatura", () => {
  it("é o inverso do vencimento", () => {
    expect(fechamentoDaFatura("2026-12-10", 3, 10)).toBe("2026-12-03");
    expect(fechamentoDaFatura("2027-01-05", 25, 5)).toBe("2026-12-25");
  });
});

describe("faturasAPagar", () => {
  it("agrupa pelo vencimento, em ordem, somando em centavos", () => {
    const faturas = faturasAPagar([
      { valor: 0.1, data_pagamento: "2026-12-10" },
      { valor: 50, data_pagamento: "2027-01-10" },
      { valor: 0.2, data_pagamento: "2026-12-10" },
    ]);
    expect(faturas.map((f) => [f.vencimento, f.total])).toEqual([
      ["2026-12-10", 0.3],
      ["2027-01-10", 50],
    ]);
  });
});

describe("limiteDisponivel", () => {
  it("desconta tudo o que está em aberto; sem limite informado, não calcula", () => {
    expect(limiteDisponivel(5000, 1840.1)).toBe(3159.9);
    expect(limiteDisponivel(1000, 1200)).toBe(-200);
    expect(limiteDisponivel(null, 100)).toBeNull();
  });
});

describe("situacaoDaFatura", () => {
  it("aberta até fechar, fechada até vencer, atrasada depois", () => {
    expect(situacaoDaFatura("2026-12-10", "2026-12-03", "2026-12-02")).toBe("aberta");
    expect(situacaoDaFatura("2026-12-10", "2026-12-03", "2026-12-03")).toBe("fechada");
    expect(situacaoDaFatura("2026-12-10", "2026-12-03", "2026-12-10")).toBe("fechada");
    expect(situacaoDaFatura("2026-12-10", "2026-12-03", "2026-12-11")).toBe("atrasada");
  });
});
