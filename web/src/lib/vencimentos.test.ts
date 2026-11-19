import { describe, expect, it } from "vitest";
import { separarPendencias } from "./vencimentos";

const HOJE = "2026-10-09";

describe("separarPendencias em centavos (LOG-19)", () => {
  it("0,10 + 0,20 é 0,30", () => {
    const r = separarPendencias([], [{ data_pagamento: "2026-12-01", valor: 0.1 }, { data_pagamento: "2026-12-01", valor: 0.2 }], "2026-11-18");
    expect(r.aVencer.total).toBe(0.3);
  });
});

describe("separarPendencias", () => {
  // Caso real que a revisão apontou: 5 contas vencidas de setembro + 1 que vence hoje.
  const vencimentos = [
    { data_pagamento: "2026-09-05", valor: 2200 },
    { data_pagamento: "2026-09-09", valor: 147.19 },
    { data_pagamento: "2026-09-09", valor: 75.81 },
    { data_pagamento: "2026-09-09", valor: 145 },
    { data_pagamento: "2026-09-10", valor: 75.74 },
    { data_pagamento: "2026-10-09", valor: 145 },
  ];
  const aPagarDoMes = [{ data_pagamento: "2026-10-09", valor: 145 }];

  it("soma o atraso de qualquer mês, sem contar quem vence hoje", () => {
    const { atrasadas } = separarPendencias(vencimentos, aPagarDoMes, HOJE);
    expect(atrasadas.qtd).toBe(5);
    expect(atrasadas.total).toBeCloseTo(2643.74, 2);
  });

  it("o a vencer do mês não repete o que já está atrasado", () => {
    const { aVencer } = separarPendencias(vencimentos, aPagarDoMes, HOJE);
    expect(aVencer).toEqual({ total: 145, qtd: 1 });
  });

  it("conta atrasada do próprio mês aparece só como atrasada", () => {
    const mes = [
      { data_pagamento: "2026-09-05", valor: 100 },
      { data_pagamento: "2026-09-30", valor: 50 },
    ];
    const r = separarPendencias([{ data_pagamento: "2026-09-05", valor: 100 }], mes, "2026-09-20");
    expect(r.atrasadas).toEqual({ total: 100, qtd: 1 });
    expect(r.aVencer).toEqual({ total: 50, qtd: 1 });
  });

  it("sem data de pagamento não é atraso, é a vencer", () => {
    const r = separarPendencias([], [{ data_pagamento: null, valor: 30 }], HOJE);
    expect(r.atrasadas.qtd).toBe(0);
    expect(r.aVencer).toEqual({ total: 30, qtd: 1 });
  });

  it("listas vazias dão zero", () => {
    expect(separarPendencias([], [], HOJE)).toEqual({
      atrasadas: { total: 0, qtd: 0 },
      aVencer: { total: 0, qtd: 0 },
    });
  });
});
