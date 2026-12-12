import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  tempoDeCompra,
  agruparPorSecao,
  categoriaDoMercado,
  contaDaLinha,
  ordemDasSecoes,
  ehSecao,
  extrairUnidadeItem,
  interpretarItemCompra,
  itensAcabando,
  itensFrequentes,
  multiplicadorQuantidade,
  mudarTipoDePreco,
  passoQuantidade,
  resumoDoPreco,
  tipoDePreco,
  totalDaLinha,
  normalizar,
  precoValido,
  SECOES,
  separarItens,
  situacaoDoMercado,
  somarPrecos,
  dividirLista,
  subtotalItens,
  sugerirSecao,
  totalSeTodosComPreco,
  ultimaCompra,
  ultimoPreco,
  variacaoPreco,
  type ItemDeHistorico,
  ehMesmoProduto, somarQuantidades,
} from "./compras";

describe("normalizar", () => {
  it("tira acento, caixa e espaço sobrando", () => {
    expect(normalizar("  Água   Sanitária ")).toBe("agua sanitaria");
  });
});

describe("separarItens", () => {
  it("separa por vírgula, ponto e vírgula e linha", () => {
    expect(separarItens("leite, pão;ovos\narroz\r\nfeijão")).toEqual(["leite", "pão", "ovos", "arroz", "feijão"]);
  });

  it("vírgula seguida de número é decimal, não separa", () => {
    expect(separarItens("queijo 0,5 kg, leite 1,5L")).toEqual(["queijo 0,5 kg", "leite 1,5L"]);
  });

  it("tira marcador de lista e partes vazias", () => {
    expect(separarItens("- leite\n• pão\n\n1. ovos\n2) sal\n[ ] café\n[x] açúcar\n* mel,,")).toEqual([
      "leite", "pão", "ovos", "sal", "café", "açúcar", "mel",
    ]);
  });

  it("número que faz parte do item fica", () => {
    expect(separarItens("2 kg arroz, 12 ovos")).toEqual(["2 kg arroz", "12 ovos"]);
  });

  it("texto vazio não vira item", () => {
    expect(separarItens("  , ;\n ")).toEqual([]);
  });
});

describe("interpretarItemCompra (Quick Add linguagem natural)", () => {
  it("extrai quantidade, nome, preço e seção de '2 Leite Integral 5,90'", () => {
    expect(interpretarItemCompra("2 Leite Integral 5,90")).toEqual({
      nome: "Leite Integral",
      quantidade: "2",
      preco: 5.9,
      secao: "Frios e laticínios",
    });
  });

  it("extrai quantidade com unidade de '3kg Frango'", () => {
    expect(interpretarItemCompra("3kg Frango")).toEqual({
      nome: "Frango",
      quantidade: "3 kg",
      preco: null,
      secao: "Açougue e peixes",
    });
  });

  it("extrai preço com R$ sem quantidade em 'Café R$ 18,90'", () => {
    expect(interpretarItemCompra("Café R$ 18,90")).toEqual({
      nome: "Café",
      quantidade: null,
      preco: 18.9,
      secao: "Mercearia",
    });
  });
});

describe("sugerirSecao", () => {
  it.each([
    ["Leite", "Frios e laticínios"],
    ["tomates", "Hortifruti"],
    ["Banana prata", "Hortifruti"],
    ["Ovos", "Hortifruti"],
    ["papel higiênico", "Higiene"],
    ["Água sanitária", "Limpeza"],
    ["água", "Bebidas"],
    ["Pão de queijo", "Padaria"],
    ["Arroz", "Mercearia"],
    ["Frango", "Açougue e peixes"],
    ["ração do gato", "Pet"],
    ["creme dental", "Higiene"],
    ["creme de leite", "Frios e laticínios"],
  ])("%s → %s", (nome, secao) => {
    expect(sugerirSecao(nome)).toBe(secao);
  });

  it("palavra inteira: 'sal' não pega 'salsicha' nem 'salada'", () => {
    expect(sugerirSecao("Sal")).toBe("Mercearia");
    expect(sugerirSecao("Salsicha")).toBe("Frios e laticínios");
    expect(sugerirSecao("Salada pronta")).toBe("Outros");
  });

  it.each(["Molho de tomate", "molhos de tomate", "Extrato de tomate", "Polpa de tomate", "Tomate pelado", "Geleia de morango", "Batata palha"])(
    "industrializado com nome de hortifruti é Mercearia: %s",
    (nome) => {
      expect(sugerirSecao(nome)).toBe("Mercearia");
    },
  );

  it("o que não reconhece vai para Outros", () => {
    expect(sugerirSecao("Pilha AA")).toBe("Outros");
    expect(sugerirSecao("")).toBe("Outros");
  });

  it("toda seção sugerida existe na lista de seções", () => {
    for (const nome of ["leite", "arroz", "sabonete", "racao", "cerveja", "pao", "alface", "carne", "x"]) {
      expect(SECOES).toContain(sugerirSecao(nome));
    }
  });
});

describe("SECOES × migration 0012", () => {
  it("o CHECK de itens_compra.secao tem as mesmas seções, na mesma ordem", () => {
    const sql = readFileSync(new URL("../../supabase/migrations/0012_lista_compras.sql", import.meta.url), "utf8");
    const bloco = sql.match(/secao in \(([^)]*)\)/)?.[1] ?? "";
    const doBanco = [...bloco.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(doBanco).toEqual([...SECOES]);
  });
});

describe("preço por item", () => {
  it("precoValido: finito, maior que zero e abaixo de 1 milhão", () => {
    expect(precoValido(6.9)).toBe(true);
    for (const ruim of [0, -1, 1_000_000, NaN, Infinity, "6,9", null, undefined]) expect(precoValido(ruim)).toBe(false);
  });

  it("somarPrecos soma só quem tem preço, sem erro de ponto flutuante", () => {
    expect(somarPrecos([{ preco: 0.1 }, { preco: 0.2 }, { preco: null }, {}])).toBe(0.3);
    expect(somarPrecos([])).toBe(0);
  });

  it("multiplicadorQuantidade e subtotalItens multiplicam quantidade numérica pelo preço unitário", () => {
    expect(multiplicadorQuantidade(null)).toBe(1);
    expect(multiplicadorQuantidade("3 un")).toBe(3);
    expect(multiplicadorQuantidade("1,5 kg")).toBe(1.5);
    expect(multiplicadorQuantidade("pacote")).toBe(1);
    expect(multiplicadorQuantidade("2x")).toBe(2);
    expect(multiplicadorQuantidade("2 l")).toBe(2);
    // g, mg e ml são o tamanho do pacote: "500 g Café 18,90" custa R$ 18,90, não 500 × 18,90.
    expect(multiplicadorQuantidade("500 g")).toBe(1);
    expect(multiplicadorQuantidade("500g")).toBe(1);
    expect(multiplicadorQuantidade("250 mg")).toBe(1);
    expect(multiplicadorQuantidade("350 ML")).toBe(1);
    expect(subtotalItens([{ preco: 18.9, quantidade: "500 g" }])).toBe(18.9);
    expect(extrairUnidadeItem("3 kg")).toBe("kg");
    expect(extrairUnidadeItem("2")).toBe("un");
    expect(extrairUnidadeItem(null)).toBe("un");
    expect(extrairUnidadeItem("pacote")).toBe("pacote");
    expect(
      subtotalItens([
        { preco: 10, quantidade: "2 un" },
        { preco: 5.5, quantidade: null },
        { preco: 20, quantidade: "1,5 kg" },
        { preco: null, quantidade: "4" },
      ]),
    ).toBe(55.5);
  });

  it("totalSeTodosComPreco: nada de total parcial", () => {
    expect(totalSeTodosComPreco([{ preco: 5 }, { preco: 2.5 }])).toBe(7.5);
    expect(totalSeTodosComPreco([{ preco: 5, quantidade: "2 un" }, { preco: 2.5 }])).toBe(12.5);
    expect(totalSeTodosComPreco([{ preco: 5 }, { preco: null }])).toBeNull();
    expect(totalSeTodosComPreco([{ preco: 5 }, {}])).toBeNull();
    expect(totalSeTodosComPreco([])).toBeNull();
  });

  it("ultimoPreco: o mais recente, com outra grafia, ignorando linhas sem preço", () => {
    const historico = [
      { nome: "Café", preco: null },
      { nome: "café", preco: 18.9 },
      { nome: "CAFE", preco: 16.5 },
      { nome: "Leite", preco: 5 },
    ];
    expect(ultimoPreco(historico, "Café")).toBe(18.9);
    expect(ultimoPreco(historico, "Arroz")).toBeNull();
    expect(ultimoPreco([], "Café")).toBeNull();
  });

  it("variacaoPreco: detecta inflação >= 15% na gôndola e desconto <= -5%", () => {
    expect(variacaoPreco(23, 20)).toEqual({ diffPct: 15, subiuMuito: true, maisBarato: false });
    expect(variacaoPreco(18, 20)).toEqual({ diffPct: -10, subiuMuito: false, maisBarato: true });
    expect(variacaoPreco(20, 20)).toBeNull();
    expect(variacaoPreco(null, 20)).toBeNull();
  });
});

describe("situacaoDoMercado", () => {
  it("quanto resta e como fica depois da lista", () => {
    const s = situacaoDoMercado(800, 412.3, 144.69);
    expect(s.restante).toBe(387.7);
    expect(s.aposALista).toBe(243.01);
    expect(s.pct).toBeCloseTo(51.5, 1);
    expect(s.pctComLista).toBeCloseTo(69.6, 1);
    expect(s.estourou).toBe(false);
    expect(s.estouraComLista).toBe(false);
  });

  it("avisa quando a lista passa do orçamento (e quando já estourou)", () => {
    const passa = situacaoDoMercado(500, 450, 100);
    expect(passa.estourou).toBe(false);
    expect(passa.estouraComLista).toBe(true);
    expect(passa.aposALista).toBe(-50);
    expect(passa.pctComLista).toBe(100);

    const estourou = situacaoDoMercado(500, 520, 0);
    expect(estourou.estourou).toBe(true);
    expect(estourou.restante).toBe(-20);
    expect(estourou.pct).toBe(100);
  });

  it("igualdade exata em centavos não conta como estouro (sem erro de ponto flutuante)", () => {
    const s = situacaoDoMercado(0.3, 0.1, 0.2);
    expect(s.estouraComLista).toBe(false);
    expect(s.aposALista).toBe(0);
  });

  it("sem orçamento não há percentual nem estouro", () => {
    const s = situacaoDoMercado(0, 300, 50);
    expect(s).toMatchObject({ pct: 0, pctComLista: 0, estourou: false, estouraComLista: false });
  });
});

describe("ultimaCompra", () => {
  it("pega só os itens do arquivamento mais recente", () => {
    const a = [
      { n: "Leite", arquivado_em: "2026-10-16T10:00:00+00:00" },
      { n: "Arroz", arquivado_em: "2026-10-23T11:05:00+00:00" },
      { n: "Café", arquivado_em: "2026-10-23T11:05:00+00:00" },
      { n: "Sal", arquivado_em: "2026-10-09T09:00:00+00:00" },
    ];
    expect(ultimaCompra(a).map((i) => i.n)).toEqual(["Arroz", "Café"]);
  });

  it("nada arquivado (ou lista vazia) → nenhuma compra", () => {
    expect(ultimaCompra([])).toEqual([]);
    expect(ultimaCompra([{ arquivado_em: null }])).toEqual([]);
  });
});

describe("categoriaDoMercado", () => {
  const cat = (id: string, nome: string) => ({ id, nome });

  it("prefere 'supermercado' a 'mercado' e ignora acento e caixa", () => {
    const cats = [cat("1", "Alimentação - Restaurante"), cat("2", "Mercado livre"), cat("3", "Alimentação - SUPERMERCADO")];
    expect(categoriaDoMercado(cats)).toBe("3");
  });

  it("cai em 'mercado' e, sem nenhuma, em nada", () => {
    expect(categoriaDoMercado([cat("1", "Casa - Mercado")])).toBe("1");
    expect(categoriaDoMercado([cat("1", "Lazer")])).toBeUndefined();
    expect(categoriaDoMercado([])).toBeUndefined();
  });
});

describe("ehSecao", () => {
  it("aceita só seção da lista", () => {
    expect(ehSecao("Padaria")).toBe(true);
    expect(ehSecao("padaria")).toBe(false);
    expect(ehSecao(undefined)).toBe(false);
  });
});

describe("agruparPorSecao", () => {
  it("segue a ordem do corredor, esconde seção vazia e mantém a ordem de inclusão", () => {
    const itens = [
      { id: 1, secao: "Bebidas" as const },
      { id: 2, secao: "Hortifruti" as const },
      { id: 3, secao: "Bebidas" as const },
    ];
    expect(agruparPorSecao(itens)).toEqual([
      { secao: "Hortifruti", itens: [itens[1]] },
      { secao: "Bebidas", itens: [itens[0], itens[2]] },
    ]);
  });

  it("lista vazia → nenhum grupo", () => {
    expect(agruparPorSecao([])).toEqual([]);
  });
});

describe("itensAcabando", () => {
  const HOJE = new Date("2026-11-04T15:00:00Z");
  // comprado há N dias (o histórico vem do mais novo para o mais antigo)
  const c = (nome: string, diasAtras: number, secao: ItemDeHistorico["secao"] = "Mercearia") => ({
    nome,
    secao,
    comprado_em: new Date(HOJE.getTime() - diasAtras * 86_400_000).toISOString(),
  });

  it("sugere o que passou do ritmo de costume, com intervalo e dias desde a última compra", () => {
    // leite a cada 7 dias, último há 9; café a cada 30, último há 10
    const historico = [c("Leite", 9), c("Café", 10), c("leite", 16), c("leite", 23), c("Café", 40), c("Café", 70)];
    expect(itensAcabando(historico, [], HOJE)).toEqual([{ nome: "Leite", secao: "Mercearia", intervalo: 7, diasDesde: 9 }]);
  });

  it("o mais atrasado primeiro; vence no dia exato do intervalo", () => {
    const historico = [c("A", 7), c("B", 20), c("A", 14), c("B", 30), c("A", 21), c("B", 40)];
    expect(itensAcabando(historico, [], HOJE).map((i) => i.nome)).toEqual(["B", "A"]);
  });

  it("precisa de 3 dias de compra diferentes e ignora o que não foi comprado", () => {
    const naoComprado = { nome: "Sal", secao: "Mercearia" as const, comprado_em: null };
    const historico = [c("Sal", 30), c("sal", 30), c("Sal", 60), naoComprado, naoComprado];
    expect(itensAcabando(historico, [], HOJE)).toEqual([]);
  });

  it("não sugere o que já está na lista e respeita o máximo", () => {
    const historico = ["A", "B", "C"].flatMap((n) => [c(n, 10), c(n, 15), c(n, 20)]);
    expect(itensAcabando(historico, ["b"], HOJE).map((i) => i.nome)).toEqual(["A", "C"]);
    expect(itensAcabando(historico, [], HOJE, { max: 1 })).toHaveLength(1);
  });

  it("mediana: uma compra fora do ritmo não estraga o intervalo", () => {
    const historico = [c("Pão", 3), c("Pão", 5), c("Pão", 7), c("Pão", 9), c("Pão", 40)];
    expect(itensAcabando(historico, [], HOJE)).toEqual([{ nome: "Pão", secao: "Mercearia", intervalo: 2, diasDesde: 3 }]);
  });
});

describe("itensFrequentes", () => {
  const h = (nome: string, secao: ItemDeHistorico["secao"] = "Mercearia"): ItemDeHistorico => ({ nome, secao });

  it("só itens repetidos, do mais para o menos frequente", () => {
    const historico = [h("Café"), h("Leite", "Frios e laticínios"), h("leite"), h("Leite"), h("Café"), h("Sal")];
    expect(itensFrequentes(historico, []).map((i) => i.nome)).toEqual(["Leite", "Café"]);
  });

  it("junta grafias do mesmo item e mostra a do uso mais recente", () => {
    const historico = [h("água sanitária", "Limpeza"), h("Agua Sanitaria", "Limpeza")];
    expect(itensFrequentes(historico, [])).toEqual([h("água sanitária", "Limpeza")]);
  });

  it("não sugere o que já está na lista", () => {
    const historico = [h("Café"), h("café"), h("Arroz"), h("arroz")];
    expect(itensFrequentes(historico, ["CAFÉ"]).map((i) => i.nome)).toEqual(["Arroz"]);
  });

  it("empate: o mais recente primeiro; respeita o máximo e o mínimo", () => {
    const historico = [h("B"), h("A"), h("B"), h("A"), h("C")];
    expect(itensFrequentes(historico, []).map((i) => i.nome)).toEqual(["B", "A"]);
    expect(itensFrequentes(historico, [], { max: 1 }).map((i) => i.nome)).toEqual(["B"]);
    expect(itensFrequentes(historico, [], { minimo: 1 }).map((i) => i.nome)).toEqual(["B", "A", "C"]);
  });

  it("histórico vazio → nada", () => {
    expect(itensFrequentes([], [])).toEqual([]);
  });
});

describe("preço do pacote × por kg (ficha do item)", () => {
  const cinco = { tamanho: 5, unidade: "kg" as const, pacote: 1 };

  it("o tipo vem da própria quantidade: kg ou litro; o resto é preço do pacote", () => {
    expect(["5 kg", "1,2kg", "2 L", "2 l"].map(tipoDePreco)).toEqual(["kg", "kg", "l", "l"]);
    expect(["", "2", "3 un", "500 g", "350 ml", "2 pct", "meia dúzia"].map(tipoDePreco)).toEqual(Array(7).fill("pacote"));
  });

  it("pacote de 5 kg a R$ 25 soma R$ 25, e não R$ 125", () => {
    const r = mudarTipoDePreco("5 kg", null, "pacote");
    expect(r).toEqual({ quantidade: "1", embalagem: cinco });
    expect(totalDaLinha(25, r.quantidade)).toBe(25);
  });

  it("volta para o preço por kg com o peso total, sem tamanho de embalagem", () => {
    expect(mudarTipoDePreco("2", cinco, "kg")).toEqual({ quantidade: "10 kg", embalagem: null });
    expect(mudarTipoDePreco("500 g", null, "kg")).toEqual({ quantidade: "0,5 kg", embalagem: null });
    expect(mudarTipoDePreco("3", null, "kg")).toEqual({ quantidade: "3 kg", embalagem: null });
    expect(mudarTipoDePreco("", null, "l")).toEqual({ quantidade: "1 l", embalagem: null });
  });

  it("− e +: um pacote por vez, 0,1 no peso, nunca abaixo de um passo", () => {
    expect(passoQuantidade("", null, 1).quantidade).toBe("2");
    expect(passoQuantidade("", null, -1).quantidade).toBe("");
    expect(passoQuantidade("3 un", null, -1).quantidade).toBe("2 un");
    expect(passoQuantidade("1,2 kg", null, 1).quantidade).toBe("1,3 kg");
    expect(passoQuantidade("0,1 kg", null, -1).quantidade).toBe("0,1 kg");
    expect(passoQuantidade("500 g", null, 1)).toEqual({ quantidade: "2", embalagem: { tamanho: 500, unidade: "g", pacote: 1 } });
    expect(passoQuantidade("meia dúzia", null, 1).quantidade).toBe("meia dúzia");
  });

  it("soma linha por linha em centavos: o total é a soma do que cada linha mostra", () => {
    expect(totalDaLinha(69.9, "0,345 kg")).toBe(24.12);
    const duas = [
      { preco: 0.99, quantidade: "1,5 kg" },
      { preco: 0.99, quantidade: "1,5 kg" },
    ];
    expect(totalDaLinha(0.99, "1,5 kg")).toBe(1.49);
    expect(subtotalItens(duas)).toBe(2.98);
  });
});

describe("último preço respeita o tipo (pacote × kg)", () => {
  const historico = [
    { nome: "Arroz", preco: 25, quantidade: "1" },
    { nome: "Arroz", preco: 6, quantidade: "2 kg" },
  ];

  it("preço de pacote não vira preço do kg, nem o contrário", () => {
    expect(ultimoPreco(historico, "arroz", "pacote")).toBe(25);
    expect(ultimoPreco(historico, "arroz", "kg")).toBe(6);
    expect(ultimoPreco(historico, "arroz", "l")).toBeNull();
  });
});

describe("preço por kg fica visível na linha e na ficha", () => {
  const texto = (preco: number, quantidade: string | null) => resumoDoPreco(preco, quantidade).replace(/\s/g, " ");

  it('"5 kg arroz 25,00" mostra o preço por kg e o total; "Do pacote" mostra só R$ 25,00', () => {
    const item = interpretarItemCompra("5 kg arroz 25,00");
    expect(texto(item.preco!, item.quantidade)).toBe("R$ 25,00/kg · R$ 125,00");
    expect(texto(item.preco!, mudarTipoDePreco(item.quantidade!, null, "pacote").quantidade)).toBe("R$ 25,00");
  });

  it("vale também para 1 kg e para litro", () => {
    expect(texto(25, "1 kg")).toBe("R$ 25,00/kg · R$ 25,00");
    expect(texto(8, "1,5 l")).toBe("R$ 8,00/l · R$ 12,00");
  });
});

describe("dividirLista ('Não tinha' e 'Depois', 0038)", () => {
  const item = (id: string, preco: number, extra: { comprado_em?: string; situacao?: "nao_tinha" | "depois" } = {}) => ({
    id,
    preco,
    quantidade: null,
    comprado_em: extra.comprado_em ?? null,
    situacao: extra.situacao ?? null,
  });
  const itens = [
    item("a", 10),
    item("b", 20, { comprado_em: "2026-12-11T10:00:00Z" }),
    item("c", 40, { situacao: "nao_tinha" }),
    item("d", 80, { situacao: "depois" }),
  ];

  it("adiado não está a comprar nem no carrinho, e não soma no total da lista", () => {
    const { pendentes, noCarrinho, adiados } = dividirLista(itens);
    expect(pendentes.map((i) => i.id)).toEqual(["a"]);
    expect(noCarrinho.map((i) => i.id)).toEqual(["b"]);
    expect(adiados.map((i) => i.id)).toEqual(["c", "d"]);
    expect(subtotalItens([...pendentes, ...noCarrinho])).toBe(30);
  });

  it("o que está no carrinho continua no carrinho, mesmo com marca antiga", () => {
    const r = dividirLista([item("e", 5, { comprado_em: "2026-12-11T10:00:00Z", situacao: "depois" })]);
    expect(r.noCarrinho).toHaveLength(1);
    expect(r.adiados).toHaveLength(0);
  });
});

describe("tempoDeCompra", () => {
  const t0 = Date.UTC(2026, 11, 12, 10, 0);
  it("conta em minutos e depois em horas", () => {
    expect(tempoDeCompra(t0, t0 + 30_000)).toBe("menos de 1 min");
    expect(tempoDeCompra(t0, t0 + 23 * 60_000 + 59_000)).toBe("23 min");
    expect(tempoDeCompra(t0, t0 + 65 * 60_000)).toBe("1 h 05");
  });
  it("relógio do aparelho para trás não dá tempo negativo", () => {
    expect(tempoDeCompra(t0, t0 - 60_000)).toBe("menos de 1 min");
  });
});

describe("contaDaLinha", () => {
  const limpa = (s: string | null) => s?.replace(/\s/g, " ") ?? null;
  it("mostra quantidade × unitário = total", () => {
    expect(limpa(contaDaLinha(5.5, "2"))).toBe("2 × R$ 5,50 = R$ 11,00");
    expect(limpa(contaDaLinha(30, "1,5 kg"))).toBe("1,5 kg × R$ 30,00/kg = R$ 45,00");
  });
  it("um pacote só não tem conta", () => {
    expect(contaDaLinha(5.5, null)).toBeNull();
    expect(contaDaLinha(18.9, "500 g")).toBeNull();
  });
});

describe("ordemDasSecoes", () => {
  it("segue a ordem em que os itens foram marcados e completa com a do corredor", () => {
    const ordem = ordemDasSecoes([
      { secao: "Bebidas", comprado_em: "2026-12-01T10:05:00Z" },
      { secao: "Limpeza", comprado_em: "2026-12-01T10:01:00Z" },
      { secao: "Bebidas", comprado_em: "2026-12-01T10:09:00Z" },
    ]);
    expect(ordem.slice(0, 3)).toEqual(["Limpeza", "Bebidas", "Hortifruti"]);
    expect(ordem).toHaveLength(SECOES.length);
  });
  it("sem compra anterior, é a do corredor", () => {
    expect(ordemDasSecoes([])).toEqual([...SECOES]);
  });
});

describe("ehMesmoProduto", () => {
  it("ignora embalagem, tamanho, acento, caixa e plural", () => {
    expect(ehMesmoProduto("Cerveja lata", "Cerveja")).toBe(true);
    expect(ehMesmoProduto("cervejas", "Cerveja Lata 350ml")).toBe(true);
    expect(ehMesmoProduto("Café 500g", "cafe")).toBe(true);
    expect(ehMesmoProduto("Refrigerante pet 2 L", "Refrigerante")).toBe(true);
  });
  it("não junta produtos diferentes", () => {
    expect(ehMesmoProduto("Leite condensado", "Leite")).toBe(false);
    expect(ehMesmoProduto("Pão de alho", "Pão")).toBe(false);
    expect(ehMesmoProduto("Lata", "Caixa")).toBe(false);
  });
});

describe("somarQuantidades", () => {
  it("soma unidades; vazio vale 1", () => {
    expect(somarQuantidades("12", "12")).toBe("24");
    expect(somarQuantidades(null, null)).toBe("2");
    expect(somarQuantidades(null, "3")).toBe("4");
  });
  it("soma o mesmo peso ou volume", () => {
    expect(somarQuantidades("2 kg", "1,5kg")).toBe("3,5 kg");
  });
  it("não soma o que não é a mesma medida", () => {
    expect(somarQuantidades("2 kg", "3")).toBeNull();
    expect(somarQuantidades("500 g", null)).toBeNull();
    expect(somarQuantidades("meia dúzia", "1")).toBeNull();
    expect(somarQuantidades("999", "1")).toBeNull();
  });
});
