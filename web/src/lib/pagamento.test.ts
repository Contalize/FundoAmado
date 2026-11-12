import { describe, expect, it } from "vitest";
import { lerAnteriores } from "./pagamento";

const ID = "11111111-1111-4111-8111-111111111111";
const MEMBRO = "22222222-2222-4222-8222-222222222222";

describe("lerAnteriores", () => {
  it("aceita data real ou nula e pagador membro ou nulo", () => {
    const entrada = [
      { id: ID, data_pagamento: "2026-11-05", pago_por: MEMBRO },
      { id: ID, data_pagamento: null, pago_por: null },
    ];
    expect(lerAnteriores(entrada, [MEMBRO])).toEqual(entrada);
  });

  it("recusa o que não é lista, lista vazia e lista acima do teto", () => {
    expect(lerAnteriores("x", [MEMBRO])).toBeNull();
    expect(lerAnteriores([], [MEMBRO])).toBeNull();
    const muitos = Array.from({ length: 501 }, () => ({ id: ID, data_pagamento: null, pago_por: null }));
    expect(lerAnteriores(muitos, [MEMBRO])).toBeNull();
  });

  it("recusa id fora do formato uuid", () => {
    expect(lerAnteriores([{ id: "1 or 1=1", data_pagamento: null, pago_por: null }], [])).toBeNull();
  });

  it("recusa data inexistente ou em outro formato", () => {
    expect(lerAnteriores([{ id: ID, data_pagamento: "2026-02-31", pago_por: null }], [])).toBeNull();
    expect(lerAnteriores([{ id: ID, data_pagamento: "05/11/2026", pago_por: null }], [])).toBeNull();
  });

  it("recusa ano fora de 2000–2100 (a faixa do banco)", () => {
    expect(lerAnteriores([{ id: ID, data_pagamento: "1999-12-31", pago_por: null }], [])).toBeNull();
    expect(lerAnteriores([{ id: ID, data_pagamento: "2101-01-01", pago_por: null }], [])).toBeNull();
  });

  it("recusa pagador que não é da família", () => {
    expect(lerAnteriores([{ id: ID, data_pagamento: null, pago_por: MEMBRO }], [])).toBeNull();
  });

  it("recusa campo ausente (undefined não é null)", () => {
    expect(lerAnteriores([{ id: ID, data_pagamento: undefined, pago_por: null }], [])).toBeNull();
  });
});
