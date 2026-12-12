import { describe, expect, it } from "vitest";
import { multiplicadorQuantidade, quantidadeDoBipe, subtotalItens } from "./compras";
import {
  compararComUltima,
  DIFERENCA_PEQUENA_PCT,
  lerPacote,
  compararEmbalagens,
  compararVarias,
  custoNormalizado,
  ehUnidade,
  lerNumero,
  type Embalagem,
  embalagemParaGuardar,
  fmtCusto,
  type UnidadeEmbalagem,
  medidaLegivel,
} from "./embalagem";

describe("custoNormalizado", () => {
  it("preço por 100 g, 100 ml e por unidade", () => {
    expect(custoNormalizado({ preco: 20, tamanho: 400, unidade: "g" })?.valor).toBeCloseTo(5);
    expect(custoNormalizado({ preco: 9, tamanho: 1, unidade: "l" })?.valor).toBeCloseTo(0.9);
    expect(custoNormalizado({ preco: 18, tamanho: 12, unidade: "un" })).toEqual({ eixo: "unidade", valor: 1.5 });
  });
  it("kg e g chegam ao mesmo número", () => {
    const kg = custoNormalizado({ preco: 10, tamanho: 1, unidade: "kg" });
    const g = custoNormalizado({ preco: 10, tamanho: 1000, unidade: "g" });
    expect(kg?.valor).toBeCloseTo(g!.valor);
  });
  it("rejeita preço ou tamanho inválido", () => {
    expect(custoNormalizado({ preco: 0, tamanho: 400, unidade: "g" })).toBeNull();
    expect(custoNormalizado({ preco: 5, tamanho: -1, unidade: "g" })).toBeNull();
    expect(custoNormalizado({ preco: NaN, tamanho: 1, unidade: "g" })).toBeNull();
  });
});

describe("compararEmbalagens", () => {
  it("requeijão: 200 g a R$ 9,00 vence 400 g a R$ 20,00 em 10%", () => {
    const r = compararEmbalagens({ preco: 20, tamanho: 400, unidade: "g" }, { preco: 9, tamanho: 200, unidade: "g" });
    expect(r?.tipo).toBe("vence");
    if (r?.tipo !== "vence") return;
    expect(r.vencedor).toBe("b");
    expect(r.economiaPct).toBeCloseTo(10);
    expect(r.equivalente).toBe(18);
    expect(r.economiaReais).toBe(2);
  });
  it("mistura de eixos é incomparável", () => {
    expect(compararEmbalagens({ preco: 5, tamanho: 500, unidade: "g" }, { preco: 5, tamanho: 500, unidade: "ml" })?.tipo).toBe(
      "incomparavel",
    );
    expect(compararEmbalagens({ preco: 5, tamanho: 500, unidade: "g" }, { preco: 5, tamanho: 6, unidade: "un" })?.tipo).toBe(
      "incomparavel",
    );
  });
  it("diferença abaixo da tolerância é empate", () => {
    // 5,00 vs 5,01 por 100 g: 0,2%
    expect(compararEmbalagens({ preco: 5, tamanho: 100, unidade: "g" }, { preco: 10.02, tamanho: 200, unidade: "g" })?.tipo).toBe(
      "empate",
    );
  });
  it("falta de número válido devolve null", () => {
    expect(compararEmbalagens({ preco: 5, tamanho: 0, unidade: "g" }, { preco: 5, tamanho: 1, unidade: "g" })).toBeNull();
  });
  it("unidades por pacote: 12 un a R$ 18 perde para 6 un a R$ 8", () => {
    const r = compararEmbalagens({ preco: 18, tamanho: 12, unidade: "un" }, { preco: 8, tamanho: 6, unidade: "un" });
    expect(r?.tipo === "vence" && r.vencedor).toBe("b");
  });
});

describe("compararComUltima", () => {
  const e = (preco: number, tamanho: number, unidade: UnidadeEmbalagem = "g"): Embalagem => ({ preco, tamanho, unidade });

  it("tamanho diferente: R$ 9,00 em 200 g contra R$ 20,00 em 400 g da última = 10% mais barato por 100 g", () => {
    const r = compararComUltima(e(9, 200), e(20, 400));
    expect(r?.tipo).toBe("menor");
    expect(r?.pct).toBeCloseTo(10);
  });
  it("o inverso é maior, sobre a última (5,00 contra 4,50 = 11,1%)", () => {
    const r = compararComUltima(e(20, 400), e(9, 200));
    expect(r?.tipo).toBe("maior");
    expect(r?.pct).toBeCloseTo(11.11, 1);
  });
  it("mesmo custo, ou diferença abaixo da tolerância, é igual", () => {
    expect(compararComUltima(e(10, 200), e(20, 400))?.tipo).toBe("igual");
    expect(compararComUltima(e(10.02, 200), e(10, 200))?.tipo).toBe("igual");
  });
  it("kg e g se comparam; g contra ml ou un não", () => {
    expect(compararComUltima(e(10, 1, "kg"), e(1, 100, "g"))?.tipo).toBe("igual");
    expect(compararComUltima(e(5, 500, "g"), e(5, 500, "ml"))).toBeNull();
    expect(compararComUltima(e(5, 500, "g"), e(5, 6, "un"))).toBeNull();
  });
  it("sem tamanho ou preço de um lado, não compara", () => {
    expect(compararComUltima(e(5, 0), e(5, 100))).toBeNull();
    expect(compararComUltima(e(0, 100), e(5, 100))).toBeNull();
  });
  it("a quantidade comprada não entra: o tamanho é o da unidade", () => {
    // 3 potes de 200 g a R$ 9,00 cada: o custo por 100 g é o de UM pote, igual ao de comprar um só.
    expect(custoNormalizado(e(9, 200))?.valor).toBeCloseTo(4.5);
    expect(compararComUltima(e(9, 200), e(9, 200))?.tipo).toBe("igual");
  });
});

describe("ehUnidade", () => {
  it("só as cinco unidades", () => {
    expect(["g", "kg", "ml", "l", "un"].every(ehUnidade)).toBe(true);
    expect(ehUnidade("mg")).toBe(false);
    expect(ehUnidade(undefined)).toBe(false);
  });
});

describe("lerNumero", () => {
  it("aceita vírgula e ponto, recusa o resto", () => {
    expect(lerNumero("1,5")).toBe(1.5);
    expect(lerNumero(" 400 ")).toBe(400);
    expect(lerNumero("")).toBeNull();
    expect(lerNumero("0")).toBeNull();
    expect(lerNumero("-3")).toBeNull();
    expect(lerNumero("400g")).toBeNull();
    expect(lerNumero("1.000")).toBeNull(); // milhar em pt-BR, não 1
    expect(lerNumero("1.25")).toBe(1.25);
  });
});

describe("quantidade do bipe não se mistura com o tamanho da embalagem", () => {
  it("só inteiro de 2 a 99; 1, vazio e lixo não gravam; '400 g' é inválido", () => {
    expect(quantidadeDoBipe("3")).toBe(3);
    expect(quantidadeDoBipe("1")).toBeNull();
    expect(quantidadeDoBipe("")).toBeNull();
    expect(quantidadeDoBipe("400 g")).toBe("invalida");
    expect(quantidadeDoBipe("0")).toBe("invalida");
    expect(quantidadeDoBipe("2,5")).toBe("invalida");
    expect(quantidadeDoBipe("100")).toBe("invalida");
  });
  it("tamanho em gramas no texto da quantidade continua sem multiplicar o subtotal", () => {
    expect(multiplicadorQuantidade("400 g")).toBe(1);
    expect(subtotalItens([{ preco: 20, quantidade: "400 g" }])).toBe(20);
    expect(subtotalItens([{ preco: 5.9, quantidade: "3" }])).toBe(17.7);
  });
});

describe("multipacote e metro (os casos do dono)", () => {
  const e = (preco: number, tamanho: number, unidade: UnidadeEmbalagem, pacote?: number): Embalagem => ({ preco, tamanho, unidade, pacote });

  it("papel higiênico: 12 rolos de 30 m (360 m) contra 24 rolos de 10 m (240 m), em R$/metro", () => {
    const r = compararEmbalagens(e(36, 30, "m", 12), e(30, 10, "m", 24));
    expect(r?.tipo).toBe("vence");
    if (r?.tipo !== "vence") return;
    expect(r.a.eixo).toBe("comprimento");
    expect(r.a.valor).toBeCloseTo(0.1); // 36 / 360
    expect(r.b.valor).toBeCloseTo(0.125); // 30 / 240
    expect(r.vencedor).toBe("a");
    expect(r.economiaPct).toBeCloseTo(20);
    expect(r.pequena).toBe(false);
  });

  it("requeijão: 2 de 200 g (R$ 9,00 cada) do mês passado contra 400 g a R$ 17,00 de hoje", () => {
    // Cada compra é o preço do pacote e o tamanho é o da unidade: 9/200 g = 4,50 por 100 g; 17/400 g = 4,25 por 100 g.
    const r = compararComUltima(e(17, 400, "g"), e(9, 200, "g"));
    expect(r?.tipo).toBe("menor");
    expect(r?.pct).toBeCloseTo(5.56, 1);
    // A quantidade comprada (2) não entra: 2 potes de R$ 9 custam o mesmo por 100 g que 1 pote.
    expect(compararComUltima(e(9, 200, "g"), e(9, 200, "g"))?.tipo).toBe("igual");
  });

  it("limpeza: 1,2 L contra 500 ml", () => {
    const r = compararEmbalagens(e(12, 1.2, "l"), e(5.5, 500, "ml"));
    expect(r?.tipo).toBe("vence"); // 1,00 por 100 ml contra 1,10 por 100 ml
    expect(r?.tipo === "vence" && r.vencedor).toBe("a");
  });

  it("metro não se compara com grama, volume nem unidade", () => {
    expect(compararEmbalagens(e(10, 30, "m"), e(10, 300, "g"))?.tipo).toBe("incomparavel");
    expect(compararEmbalagens(e(10, 30, "m"), e(10, 12, "un"))?.tipo).toBe("incomparavel");
  });

  it("pacote: inteiro de 1 a 999; vazio vale 1; o resto é inválido", () => {
    expect(lerPacote("")).toBe(1);
    expect(lerPacote(" 12 ")).toBe(12);
    for (const ruim of ["0", "1000", "2,5", "abc", "-3"]) expect(lerPacote(ruim)).toBeNull();
    expect(custoNormalizado(e(10, 30, "m", 0))).toBeNull();
    expect(custoNormalizado(e(10, 30, "m", 2.5))).toBeNull();
  });

  it("diferença pequena (abaixo de 5%) é marcada; a tolerância de empate continua 0,5%", () => {
    const r = compararEmbalagens(e(100, 100, "g"), e(103, 100, "g")); // 3% de diferença
    expect(r?.tipo === "vence" && r.pequena).toBe(true);
    expect(DIFERENCA_PEQUENA_PCT).toBe(5);
  });

  it("dízima não derruba a comparação (R$ 7,99 dividido em 3 unidades)", () => {
    const r = compararEmbalagens(e(7.99, 1, "un", 3), e(2.66, 1, "un"));
    expect(r?.tipo).toBe("empate"); // 2,6633 contra 2,66: 0,12%
  });
});

describe("comparar: cm, folhas, preço por metro e entradas absurdas", () => {
  it("cm conta como comprimento", () => {
    const r = compararEmbalagens({ preco: 10, tamanho: 3000, unidade: "cm" }, { preco: 10, tamanho: 30, unidade: "m" });
    expect(r?.tipo).toBe("empate");
  });

  it("folhas e unidades nunca se comparam", () => {
    const r = compararEmbalagens({ preco: 10, tamanho: 100, unidade: "folhas" }, { preco: 10, tamanho: 100, unidade: "un" });
    expect(r?.tipo).toBe("incomparavel");
  });

  it("custo abaixo de R$ 0,10 aparece com quatro casas", () => {
    expect(fmtCusto(20 / 360)).toContain("0,0556");
    expect(fmtCusto(14.4 / 240)).toContain("0,0600");
    expect(fmtCusto(1.5)).toContain("1,50");
  });

  it("número absurdo não vira conta", () => {
    expect(compararEmbalagens({ preco: 1e308, tamanho: 1e308, unidade: "kg" }, { preco: 1, tamanho: 1, unidade: "kg" })).toBeNull();
  });

  it("para gravar: cm vira metro, folhas fica sem tamanho", () => {
    expect(embalagemParaGuardar({ preco: 5, tamanho: 50, unidade: "cm" })).toEqual({ tamanho: 0.5, unidade: "m", pacote: 1 });
    expect(embalagemParaGuardar({ preco: 5, tamanho: 100, unidade: "folhas" })).toBeNull();
  });
});

describe("compararVarias", () => {
  const e = (preco: number, tamanho: number, unidade: "g" | "kg" | "ml" | "l" | "un") => ({ preco, tamanho, unidade });
  it("acha a mais barata entre três, com g e kg juntos, e a economia pela quantidade que vou levar", () => {
    // 400 g a 20 = 5,00/100 g · 1 kg a 40 = 4,00/100 g · 200 g a 9 = 4,50/100 g
    const r = compararVarias([e(20, 400, "g"), e(40, 1, "kg"), e(9, 200, "g")], 2);
    expect(r.tipo).toBe("vence");
    if (r.tipo !== "vence") return;
    expect([r.melhor, r.segunda]).toEqual([1, 2]);
    expect(Math.round(r.economiaPct)).toBe(11);
    expect(r.economiaReais).toBe(10); // 2 kg: 90 na segunda, 80 na melhor
  });
  it("ignora a linha em branco e pede duas", () => {
    expect(compararVarias([e(20, 400, "g"), e(Number.NaN, Number.NaN, "g")]).tipo).toBe("incompleto");
    expect(compararVarias([e(20, 400, "g"), e(Number.NaN, 1, "g"), e(9, 200, "g")]).tipo).toBe("vence");
  });
  it("peso com volume não se compara; custos iguais empatam", () => {
    expect(compararVarias([e(5, 1, "kg"), e(5, 1, "l")]).tipo).toBe("incomparavel");
    expect(compararVarias([e(5, 500, "ml"), e(10, 1, "l")]).tipo).toBe("empate");
  });
});

describe("medidaLegivel", () => {
  it("sobe de unidade a partir de 1000 e usa vírgula", () => {
    expect(medidaLegivel(1000, "g")).toBe("1 kg");
    expect(medidaLegivel(1000, "ml")).toBe("1 L");
    expect(medidaLegivel(1500, "g")).toBe("1,5 kg");
    expect(medidaLegivel(500, "g")).toBe("500 g");
    expect(medidaLegivel(1.5, "l")).toBe("1,5 L");
    expect(medidaLegivel(12, "un")).toBe("12 un");
  });
});
