import { describe, expect, it } from "vitest";
import { avisoExclusao, gastoPorProjeto, prazoPassou, proximaEtapaPorProjeto } from "./projetos";

const P = "projeto-1";
const Q = "projeto-2";

describe("gastoPorProjeto", () => {
  it("separa pago e a pagar por projeto, só com despesa ligada", () => {
    const g = gastoPorProjeto([
      { projeto_id: P, tipo: "Despesa", valor: 100, status_pagamento: "Pago" },
      { projeto_id: P, tipo: "Despesa", valor: 50, status_pagamento: "A Pagar" },
      { projeto_id: P, tipo: "Receita", valor: 999, status_pagamento: "Pago" }, // reembolso não abate
      { projeto_id: Q, tipo: "Despesa", valor: 30, status_pagamento: "A Pagar" },
      { projeto_id: null, tipo: "Despesa", valor: 70, status_pagamento: "Pago" },
    ]);
    expect(g.get(P)).toEqual({ pago: 100, aPagar: 50, total: 150 });
    expect(g.get(Q)).toEqual({ pago: 0, aPagar: 30, total: 30 });
    expect(g.size).toBe(2);
  });

  it("soma em centavos (0,10 + 0,20 = 0,30, não 0,30000000000000004)", () => {
    const g = gastoPorProjeto([
      { projeto_id: P, tipo: "Despesa", valor: 0.1, status_pagamento: "Pago" },
      { projeto_id: P, tipo: "Despesa", valor: 0.2, status_pagamento: "A Pagar" },
      { projeto_id: P, tipo: "Despesa", valor: 0.2, status_pagamento: "Pago" },
    ]);
    expect(g.get(P)).toEqual({ pago: 0.3, aPagar: 0.2, total: 0.5 });
  });
});

describe("proximaEtapaPorProjeto", () => {
  const etapa = (nome: string, pct_fisico: number, prazo: string | null, projeto_id = P) => ({
    nome,
    pct_fisico,
    prazo,
    projeto_id,
  });

  it("pega a não concluída de prazo mais cedo", () => {
    const m = proximaEtapaPorProjeto([
      etapa("Pintura", 0, "2026-12-10"),
      etapa("Elétrica", 100, "2026-11-01"), // concluída
      etapa("Piso", 40, "2026-11-20"),
      etapa("Marcenaria", 0, null),
    ]);
    expect(m.get(P)?.nome).toBe("Piso");
  });

  it("sem nenhum prazo, fica a primeira não concluída da lista", () => {
    const m = proximaEtapaPorProjeto([etapa("Feita", 100, null), etapa("Buffet", 0, null), etapa("Som", 0, null)]);
    expect(m.get(P)?.nome).toBe("Buffet");
  });

  it("projeto com tudo concluído não tem próxima etapa", () => {
    const m = proximaEtapaPorProjeto([etapa("A", 100, "2026-11-01"), etapa("B", 30, null, Q)]);
    expect(m.has(P)).toBe(false);
    expect(m.get(Q)?.nome).toBe("B");
  });
});

describe("prazoPassou", () => {
  const HOJE = "2026-11-04";
  it("só em projeto ativo com data limite antes de hoje", () => {
    expect(prazoPassou({ status: "Ativo", data_limite: "2026-09-29" }, HOJE)).toBe(true);
    expect(prazoPassou({ status: "Ativo", data_limite: HOJE }, HOJE)).toBe(false);
    expect(prazoPassou({ status: "Ativo", data_limite: null }, HOJE)).toBe(false);
    expect(prazoPassou({ status: "Concluído", data_limite: "2026-09-29" }, HOJE)).toBe(false);
  });
});

describe("avisoExclusao", () => {
  it("diz o nome, o que vai junto e o que fica", () => {
    expect(avisoExclusao("Casamento", { etapas: 3, cotacoes: 1, lancamentos: 12 })).toBe(
      'Excluir o projeto "Casamento"? Vão junto 3 etapas e 1 cotação. 12 lançamentos ligados e as metas do projeto continuam, só sem o vínculo.',
    );
  });

  it("projeto vazio não fala de etapas nem cotações", () => {
    expect(avisoExclusao("Viagem", { etapas: 0, cotacoes: 0, lancamentos: 0 })).toBe(
      'Excluir o projeto "Viagem"? Lançamentos e metas ligados continuam, só sem o vínculo.',
    );
  });
});
