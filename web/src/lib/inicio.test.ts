import { describe, expect, it } from "vitest";
import { fmtBRL } from "./format";
import { diasSemLancar, gastoAteODia, passosConfiguracao, textoComparativo } from "./inicio";

const OUTUBRO = { mes: 10, ano: 2026 };

describe("gastoAteODia", () => {
  const linhas = [
    { data: "2026-10-01", valor: 100, tipo: "Despesa" },
    { data: "2026-10-04", valor: 50.25, tipo: "Despesa" },
    { data: "2026-10-05", valor: 900, tipo: "Despesa" },
    { data: "2026-10-02", valor: 5000, tipo: "Receita" },
    { data: "2026-11-01", valor: 70, tipo: "Despesa" },
  ];

  it("soma só despesas do mês, até o dia pedido (inclusive)", () => {
    expect(gastoAteODia(linhas, OUTUBRO, 4)).toBe(150.25);
  });

  it("sem dia, conta o mês inteiro", () => {
    expect(gastoAteODia(linhas, OUTUBRO)).toBe(1050.25);
  });

  it("não mistura outro mês", () => {
    expect(gastoAteODia(linhas, { mes: 11, ano: 2026 }, 4)).toBe(70);
  });
});

describe("textoComparativo", () => {
  it("mês em andamento compara com o mesmo trecho do anterior", () => {
    expect(textoComparativo(500, 620, OUTUBRO, 4)).toBe(`${fmtBRL(120)} a menos que de 1 a 4 de outubro`);
    expect(textoComparativo(700, 620, OUTUBRO, 4)).toBe(`${fmtBRL(80)} a mais que de 1 a 4 de outubro`);
  });

  it("no dia 1 não escreve 'de 1 a 1'", () => {
    expect(textoComparativo(10, 20, OUTUBRO, 1)).toBe(`${fmtBRL(10)} a menos que em 1º de outubro`);
  });

  it("dia que passa do fim do mês anterior compara com ele inteiro", () => {
    expect(textoComparativo(10, 20, { mes: 9, ano: 2026 }, 31)).toBe(`${fmtBRL(10)} a menos que em setembro`);
  });

  it("nada lançado no mês não vira 'a menos'", () => {
    expect(textoComparativo(0, 620, OUTUBRO, 4)).toBe("Nenhum gasto lançado neste mês até hoje");
    expect(textoComparativo(0, 620, OUTUBRO)).toBe("Nenhum gasto lançado neste mês");
  });

  it("mês fechado compara com o anterior inteiro", () => {
    expect(textoComparativo(300, 300, OUTUBRO)).toBe("O mesmo que em outubro");
  });

  it("sem gasto no anterior não inventa variação", () => {
    expect(textoComparativo(300, 0, OUTUBRO, 4)).toBe("Sem gastos de 1 a 4 de outubro para comparar");
  });

  it("diferença de centavos não vira 'o mesmo' por arredondamento errado", () => {
    expect(textoComparativo(100.1, 100, OUTUBRO)).toBe(`${fmtBRL(0.1)} a mais que em outubro`);
  });
});

describe("diasSemLancar", () => {
  it("retorna null quando lançou há poucos dias ou não há data anterior", () => {
    expect(diasSemLancar(null, "2026-11-10")).toBeNull();
    expect(diasSemLancar("2026-11-08", "2026-11-10")).toBeNull();
  });

  it("retorna a contagem quando faz 5 dias ou mais sem lançar", () => {
    expect(diasSemLancar("2026-11-01", "2026-11-10")).toBe(9);
    expect(diasSemLancar("2026-11-05", "2026-11-10")).toBe(5);
  });
});

describe("passosConfiguracao", () => {
  it("inclui progresso dotado ('Criar a família') e conta passos pendentes", () => {
    const res = passosConfiguracao({
      semRenda: true,
      contasDisponiveis: true,
      temContas: false,
      temSegundoMembro: false,
      temVaga: true,
      temConvitePendente: false,
    });
    expect(res.feitos).toBe(1);
    expect(res.total).toBe(4);
    expect(res.completo).toBe(false);
  });

  it("marca completo quando renda, contas e parceiro estão resolvidos", () => {
    const res = passosConfiguracao({
      semRenda: false,
      contasDisponiveis: true,
      temContas: true,
      temSegundoMembro: true,
      temVaga: false,
      temConvitePendente: false,
    });
    expect(res.feitos).toBe(4);
    expect(res.total).toBe(4);
    expect(res.completo).toBe(true);
  });
});
