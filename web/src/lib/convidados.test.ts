import { describe, expect, it } from "vitest";
import {
  analisarFisicoFinanceiro,
  custoPorConvidado,
  resumoConvidados,
  sugerirDistribuicaoOrcamento,
  type ConvidadoGrupo,
} from "./convidados";

const grupo = (extra: Partial<ConvidadoGrupo> = {}): ConvidadoGrupo => ({
  id: "g1",
  group_name: "Tios",
  side: "Comum",
  adults: 2,
  children: 0,
  status: "confirmado",
  dietary_notes: null,
  ...extra,
});

describe("resumoConvidados", () => {
  it("calcula confirmados, pendentes, recusados e equivalente de buffet (criança = 0,5)", () => {
    const r = resumoConvidados([
      grupo({ id: "1", adults: 2, children: 2, status: "confirmado" }), // 4 pessoas, 3 equiv
      grupo({ id: "2", adults: 3, children: 1, status: "pendente" }), // 4 pessoas, 3.5 equiv
      grupo({ id: "3", adults: 2, children: 0, status: "recusado" }), // 2 pessoas, 0 equiv
    ]);

    expect(r).toEqual({
      totalGrupos: 3,
      totalPessoas: 10,
      confirmadosPessoas: 4,
      confirmadosAdultos: 2,
      confirmadosCriancas: 2,
      pendentesPessoas: 4,
      recusadosPessoas: 2,
      pagantesBuffetEquivalente: 6.5,
      pagantesConfirmadosEquivalente: 3,
    });
  });

  it("lista vazia devolve zeros", () => {
    expect(resumoConvidados([])).toEqual({
      totalGrupos: 0,
      totalPessoas: 0,
      confirmadosPessoas: 0,
      confirmadosAdultos: 0,
      confirmadosCriancas: 0,
      pendentesPessoas: 0,
      recusadosPessoas: 0,
      pagantesBuffetEquivalente: 0,
      pagantesConfirmadosEquivalente: 0,
    });
  });
});

describe("custoPorConvidado", () => {
  it("divide orçamento pelo equivalente pagante em centavos exatos", () => {
    expect(custoPorConvidado(60000, 120)).toBe(500);
    expect(custoPorConvidado(10000, 3)).toBe(3333.33);
  });

  it("retorna 0 quando orçamento ou pagantes são zero ou inválidos", () => {
    expect(custoPorConvidado(0, 100)).toBe(0);
    expect(custoPorConvidado(50000, 0)).toBe(0);
    expect(custoPorConvidado(-100, 10)).toBe(0);
  });
});

describe("sugerirDistribuicaoOrcamento", () => {
  it("distribui proporcionalmente priorizando buffet/espaço e fecha 100% dos centavos no último item", () => {
    const etapas = [
      { id: "e1", nome: "12 a 9 meses antes: espaço, buffet e convidados", orcado: 0 },
      { id: "e2", nome: "9 a 6 meses antes: foto, música e trajes", orcado: 0 },
      { id: "e3", nome: "6 a 4 meses antes: convites, decoração e transporte", orcado: 0 },
      { id: "e4", nome: "1 mês antes: confirmações", orcado: 0 },
    ];
    const dist = sugerirDistribuicaoOrcamento(50000.01, etapas);
    const somaCentavos = dist.reduce((acc, e) => acc + Math.round(e.orcado * 100), 0);

    expect(somaCentavos).toBe(5000001);
    // Espaço/buffet recebe mais que foto/música, que recebe mais que decoração, que recebe mais que confirmações
    expect(dist[0].orcado).toBeGreaterThan(dist[1].orcado);
    expect(dist[1].orcado).toBeGreaterThan(dist[2].orcado);
    expect(dist[2].orcado).toBeGreaterThan(dist[3].orcado);
  });

  it("preserva etapas que já têm orçamento preenchido e distribui o saldo nas zeradas", () => {
    const etapas = [
      { id: "e1", nome: "Buffet", orcado: 20000 },
      { id: "e2", nome: "Fotografia", orcado: 0 },
      { id: "e3", nome: "Música", orcado: 0 },
    ];
    const dist = sugerirDistribuicaoOrcamento(30000, etapas);
    expect(dist[0].orcado).toBe(20000);
    expect(dist[1].orcado).toBe(5000);
    expect(dist[2].orcado).toBe(5000);
  });
});

describe("analisarFisicoFinanceiro", () => {
  it("dispara alerta quando % financeiro pago supera % físico médio em mais de 15 pontos", () => {
    const r = analisarFisicoFinanceiro(
      [
        { pct_fisico: 20, orcado: 10000 },
        { pct_fisico: 40, orcado: 10000 },
      ],
      10000, // 50% de 20.000
      20000,
    );
    expect(r).toEqual({
      pctFisicoMedio: 30,
      pctFinanceiroPago: 50,
      descolamentoPct: 20,
      alertaAdiantamento: true,
    });
  });

  it("não dispara alerta quando descolamento é de até 15 pontos ou obra está em dia", () => {
    const r = analisarFisicoFinanceiro(
      [
        { pct_fisico: 40, orcado: 0 },
        { pct_fisico: 50, orcado: 0 },
      ],
      5500, // 55% de 10.000 (descolamento = 55 - 45 = 10 <= 15)
      10000,
    );
    expect(r).toEqual({
      pctFisicoMedio: 45,
      pctFinanceiroPago: 55,
      descolamentoPct: 10,
      alertaAdiantamento: false,
    });
  });
});
