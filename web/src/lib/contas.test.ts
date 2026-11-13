import { describe, expect, it } from "vitest";
import {
  chequeEspecial,
  contaServeResp,
  diasNoVermelhoNoMes,
  nomeDoTipoConta,
  saldoValido,
  somarSaldos,
  validarTransferencia,
} from "./contas";

describe("contaServeResp", () => {
  it("conta do casal só recebe lançamento do casal; a pessoal recebe os dois", () => {
    expect(contaServeResp({ resp_type: "casal" }, "casal")).toBe(true);
    expect(contaServeResp({ resp_type: "casal" }, "member")).toBe(false);
    expect(contaServeResp({ resp_type: "member" }, "member")).toBe(true);
    expect(contaServeResp({ resp_type: "member" }, "casal")).toBe(true);
  });
});

describe("saldoValido", () => {
  it("arredonda em centavos e aceita negativo e zero", () => {
    expect(saldoValido(10.005)).toBeCloseTo(10.01, 2);
    expect(saldoValido(-50.5)).toBe(-50.5);
    expect(saldoValido(0)).toBe(0);
  });

  it("recusa o que não é número ou não cabe no banco", () => {
    expect(saldoValido(Number.NaN)).toBeNull();
    expect(saldoValido(Number.POSITIVE_INFINITY)).toBeNull();
    expect(saldoValido(1e10)).toBeNull();
  });
});

describe("nomeDoTipoConta", () => {
  it("rótulo em português de cada tipo", () => {
    expect(nomeDoTipoConta("corrente")).toBe("Conta corrente");
    expect(nomeDoTipoConta("poupanca")).toBe("Poupança");
    expect(nomeDoTipoConta("carteira")).toBe("Carteira");
    expect(nomeDoTipoConta("investimento")).toBe("Investimento");
  });
});

describe("somarSaldos", () => {
  it("soma e aceita saldo negativo (cheque especial)", () => {
    expect(somarSaldos([{ saldo: 1200 }, { saldo: 3150 }, { saldo: -50.5 }])).toBeCloseTo(4299.5, 2);
    expect(somarSaldos([])).toBe(0);
  });
});

describe("validarTransferencia", () => {
  const ok = { origem: "a", destino: "b", valor: 100, data: "2026-10-10" };

  it("aceita uma transferência completa", () => {
    expect(validarTransferencia(ok)).toBeNull();
  });

  it("recusa contas iguais, ausentes e valor inválido", () => {
    expect(validarTransferencia({ ...ok, destino: "a" })).toMatch(/diferentes/);
    expect(validarTransferencia({ ...ok, origem: "" })).toMatch(/origem/);
    expect(validarTransferencia({ ...ok, destino: "" })).toMatch(/destino/);
    expect(validarTransferencia({ ...ok, valor: 0 })).toMatch(/valor/);
    expect(validarTransferencia({ ...ok, valor: -5 })).toMatch(/valor/);
    expect(validarTransferencia({ ...ok, valor: Number.NaN })).toMatch(/valor/);
  });

  it("exige data", () => {
    expect(validarTransferencia({ ...ok, data: "" })).toMatch(/data/i);
  });

  it("recusa data fora do formato ou fora de 2000–2100", () => {
    expect(validarTransferencia({ ...ok, data: "20266-10-10" })).toMatch(/válida/);
    expect(validarTransferencia({ ...ok, data: "infinity" })).toMatch(/válida/);
    expect(validarTransferencia({ ...ok, data: "1999-12-31" })).toMatch(/válida/);
    expect(validarTransferencia({ ...ok, data: "2101-01-01" })).toMatch(/válida/);
    expect(validarTransferencia({ ...ok, data: "2100-12-31" })).toBeNull();
  });
});

describe("diasNoVermelhoNoMes", () => {
  it("conta os dias do mês que terminaram negativos, desfazendo os movimentos de trás para frente", () => {
    // Fim do dia 10: -300 (hoje). Dia 10 saiu 100 → fim do dia 9: -200. Dia 8 saiu 500 → fim do dia 7: +300.
    const movimentos = [
      { data: "2026-11-10", valor: -100 },
      { data: "2026-11-08", valor: -500 },
    ];
    expect(diasNoVermelhoNoMes(-300, movimentos, "2026-11-10")).toBe(3); // dias 8, 9 e 10
  });

  it("não conta o mês anterior e trata movimento futuro como de hoje", () => {
    expect(diasNoVermelhoNoMes(-50, [], "2026-11-03")).toBe(3);
    expect(diasNoVermelhoNoMes(-50, [{ data: "2026-11-20", valor: -80 }], "2026-11-03")).toBe(1);
  });

  it("no azul, zero; centavos não viram vermelho por arredondamento", () => {
    expect(diasNoVermelhoNoMes(0.3, [{ data: "2026-11-02", valor: 0.1 }, { data: "2026-11-02", valor: 0.2 }], "2026-11-02")).toBe(0);
  });
});

describe("chequeEspecial", () => {
  it("no vermelho: quanto usa, quanto sobra do limite e dos dias sem juros", () => {
    expect(chequeEspecial({ saldo: -320, limite_cheque_especial: 2000, dias_sem_juros: 10 }, 4)).toEqual({
      usado: 320,
      livre: 1680,
      diasRestantes: 6,
    });
    expect(chequeEspecial({ saldo: -320, limite_cheque_especial: null, dias_sem_juros: 10 }, 12)).toEqual({
      usado: 320,
      livre: null,
      diasRestantes: 0,
    });
  });

  it("no azul, sem aviso", () => {
    expect(chequeEspecial({ saldo: 0, limite_cheque_especial: 2000, dias_sem_juros: 10 }, 0)).toBeNull();
  });
});
