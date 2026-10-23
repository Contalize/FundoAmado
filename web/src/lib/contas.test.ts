import { describe, expect, it } from "vitest";
import { contaServeResp, nomeDoTipoConta, saldoValido, somarSaldos, validarTransferencia } from "./contas";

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
