import { describe, expect, it } from "vitest";
import {
  calcularDivisaoPorRendas,
  regrasDoRegime,
  sugerirRateioItem,
  type TipoRegimeBens,
} from "./regime-bens";

describe("Regimes de Bens e Modelos Familiares", () => {
  it("calcula divisão proporcional pela renda líquida com soma exata de 100%", () => {
    // Afonso ganha R$ 7.000, Mariana R$ 3.000 -> Proporção 70% / 30%
    const r1 = calcularDivisaoPorRendas([
      { membroId: "a", rendaLiquida: 7000 },
      { membroId: "m", rendaLiquida: 3000 },
    ]);
    expect(r1.partes.a).toBe(70);
    expect(r1.partes.m).toBe(30);
    expect(r1.somaPartes).toBe(100);

    // Dízimas periódicas: 3 pessoas ganhando 3k, 3k, 3k -> 33.34%, 33.33%, 33.33%
    const r2 = calcularDivisaoPorRendas([
      { membroId: "p1", rendaLiquida: 3000 },
      { membroId: "p2", rendaLiquida: 3000 },
      { membroId: "p3", rendaLiquida: 3000 },
    ]);
    expect(r2.somaPartes).toBe(100);
    expect(r2.partes.p1 + r2.partes.p2 + r2.partes.p3).toBe(100);
  });

  it("quando rendas forem zeradas, divide em partes iguais", () => {
    const r = calcularDivisaoPorRendas([
      { membroId: "a", rendaLiquida: 0 },
      { membroId: "m", rendaLiquida: 0 },
    ]);
    expect(r.partes.a).toBe(50);
    expect(r.partes.m).toBe(50);
    expect(r.somaPartes).toBe(100);
  });

  it("regrasDoRegime fornece metadados claros e embasamento para cada regime", () => {
    const regimes: TipoRegimeBens[] = [
      "comunhao_parcial",
      "separacao_total",
      "proporcional_renda",
      "comunhao_universal",
      "livre_grupo",
    ];

    for (const reg of regimes) {
      const info = regrasDoRegime(reg);
      expect(info.nome.length).toBeGreaterThan(0);
      expect(info.resumo.length).toBeGreaterThan(0);
      expect(info.baseJuridica.length).toBeGreaterThan(0);
    }
  });

  it("sugerirRateioItem orienta corretamente despesas conforme o regime", () => {
    // Na Separação Total, patrimônio pessoal é individual e só moradia é rateada
    expect(sugerirRateioItem("separacao_total", "pessoal")).toBe("member");
    expect(sugerirRateioItem("separacao_total", "moradia")).toBe("casal");

    // Na Comunhão Parcial, moradia e patrimônio novo são do casal
    expect(sugerirRateioItem("comunhao_parcial", "moradia")).toBe("casal");
    expect(sugerirRateioItem("comunhao_parcial", "patrimonio")).toBe("casal");
  });
});
