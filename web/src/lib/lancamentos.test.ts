import { describe, expect, it } from "vitest";
import {
  calcularRateio,
  categoriaServeTipo,
  categoriaSugerida,
  gerarParcelas,
  normalizarDescricao,
  parcelaTexto,
  statusDaFixa,
  sugestoesDeCategoria,
  sugestoesDeTexto,
  validarLancamento,
} from "./lancamentos";

describe("calcularRateio", () => {
  it("divide exatamente quando o valor é múltiplo do percentual", () => {
    expect(calcularRateio(100, 50)).toEqual({ valorPrimeiro: 50, valorSegundo: 50 });
  });

  it("a segunda parte absorve o arredondamento (nunca perde centavo)", () => {
    const { valorPrimeiro, valorSegundo } = calcularRateio(100, 33);
    expect(valorPrimeiro).toBe(33);
    expect(valorSegundo).toBe(67);
    expect(Number((valorPrimeiro + valorSegundo).toFixed(2))).toBe(100);
  });
});

describe("gerarParcelas", () => {
  // Compra de R$ 89,90 em 12x no dia 20/09/2026, sem vencimento informado (usa o padrão:
  // dia 20 do mês seguinte à compra).
  const parcelas = gerarParcelas(89.9, 12, new Date("2026-09-20T12:00:00"));

  it("gera a quantidade certa de parcelas", () => {
    expect(parcelas).toHaveLength(12);
  });

  it("a última parcela absorve o arredondamento e a soma fecha o total", () => {
    expect(parcelas[0].valor).toBe(7.49);
    expect(parcelas[11].valor).toBe(7.51);
    const soma = parcelas.reduce((s, p) => s + p.valor, 0);
    expect(Number(soma.toFixed(2))).toBe(89.9);
  });

  it("1ª parcela cai no mês seguinte à compra; vencimento no dia 20 informado por padrão", () => {
    expect(parcelas[0].data).toBe("2026-10-01");
    expect(parcelas[0].dataPagamento).toBe("2026-10-20");
    expect(parcelas[11].data).toBe("2027-09-01");
    expect(parcelas[11].dataPagamento).toBe("2027-09-20");
  });

  it("numera parcelaNum/parcelaTotal corretamente", () => {
    expect(parcelas[0]).toMatchObject({ parcelaNum: 1, parcelaTotal: 12 });
    expect(parcelas[11]).toMatchObject({ parcelaNum: 12, parcelaTotal: 12 });
  });

  it("vencimento em dia que não existe no mês de destino usa o último dia (dia 31 -> fevereiro)", () => {
    // Vencimento base dia 31/01; a parcela 1 (i=1) cairia em 31/02, que não existe -> 28/02.
    const p = gerarParcelas(300, 3, new Date("2025-12-15T12:00:00"), new Date("2026-01-31T12:00:00"));
    expect(p[0].dataPagamento).toBe("2026-01-31");
    expect(p[1].dataPagamento).toBe("2026-02-28");
    expect(p[2].dataPagamento).toBe("2026-03-31");
  });

  it("clampa parcelas fora de 1..48", () => {
    expect(gerarParcelas(100, 0, new Date("2026-01-01T12:00:00"))).toHaveLength(1);
    expect(gerarParcelas(100, 999, new Date("2026-01-01T12:00:00"))).toHaveLength(48);
  });
});

describe("categoriaServeTipo", () => {
  it.each([
    ["Despesa Fixa", "Despesa", true],
    ["Despesa Variável", "Despesa", true],
    ["Investimento", "Despesa", true],
    ["Receita", "Despesa", false],
    ["Receita", "Receita", true],
    ["Investimento", "Receita", true],
    ["Despesa Fixa", "Receita", false],
    ["Despesa Variável", "Receita", false],
  ] as const)("%s serve para %s? %s", (nivel1, tipo, esperado) => {
    expect(categoriaServeTipo(nivel1, tipo)).toBe(esperado);
  });
});

describe("sugestoesDeTexto", () => {
  it("agrupa por frequência ignorando maiúsculas, mostra a grafia mais recente e ignora vazios", () => {
    expect(sugestoesDeTexto(["Nubank", "itaú", "nubank", null, "  ", "NUBANK", "Itaú", "Inter"])).toEqual([
      "Nubank",
      "itaú",
      "Inter",
    ]);
  });

  it("lista vazia dá sugestões vazias", () => {
    expect(sugestoesDeTexto([])).toEqual([]);
  });
});

describe("parcelaTexto", () => {
  it("mostra a parcela quando existe", () => {
    expect(parcelaTexto(3, 4)).toBe("3/4");
  });

  it("lançamento à vista não tem parcela", () => {
    expect(parcelaTexto(null, null)).toBe("");
    expect(parcelaTexto(1, null)).toBe("");
  });
});

describe("normalizarDescricao", () => {
  it("ignora maiúsculas, acentos e espaços repetidos", () => {
    expect(normalizarDescricao("  Padaria   São João ")).toBe("padaria sao joao");
  });
});

describe("sugestoesDeCategoria", () => {
  // Do lançamento mais novo pro mais antigo, como a consulta devolve.
  const historico = [
    { descricao: "Mercado", categoria_id: "c-mercado", tipo: "Despesa" as const },
    { descricao: "Salário", categoria_id: "c-salario", tipo: "Receita" as const },
    { descricao: "Padaria", categoria_id: "c-padaria", tipo: "Despesa" as const },
    { descricao: "mercado", categoria_id: "c-feira", tipo: "Despesa" as const },
    { descricao: "Mercado ", categoria_id: "c-mercado", tipo: "Despesa" as const },
  ];

  it("lista as categorias mais usadas de cada tipo, da mais à menos usada", () => {
    const { frequentes } = sugestoesDeCategoria(historico);
    expect(frequentes.Despesa).toEqual(["c-mercado", "c-padaria", "c-feira"]);
    expect(frequentes.Receita).toEqual(["c-salario"]);
  });

  it("respeita o limite de categorias frequentes", () => {
    expect(sugestoesDeCategoria(historico, 2).frequentes.Despesa).toEqual(["c-mercado", "c-padaria"]);
  });

  it("guarda a categoria mais recente de cada descrição", () => {
    expect(sugestoesDeCategoria(historico).porDescricao).toEqual({
      mercado: "c-mercado",
      salario: "c-salario",
      padaria: "c-padaria",
    });
  });

  it("histórico vazio não sugere nada", () => {
    expect(sugestoesDeCategoria([])).toEqual({ frequentes: { Despesa: [], Receita: [] }, porDescricao: {} });
  });
});

describe("categoriaSugerida", () => {
  const porDescricao = { mercado: "c-mercado" };

  it("acha a categoria ignorando maiúsculas e acentos", () => {
    expect(categoriaSugerida(porDescricao, " MERCADO ")).toBe("c-mercado");
  });

  it("descrição desconhecida ou vazia não sugere", () => {
    expect(categoriaSugerida(porDescricao, "Farmácia")).toBeNull();
    expect(categoriaSugerida(porDescricao, "   ")).toBeNull();
  });

  it("não confunde a descrição com propriedades do objeto", () => {
    expect(categoriaSugerida(porDescricao, "constructor")).toBeNull();
  });
});

describe("validarLancamento", () => {
  const base = {
    data: "2026-09-22",
    descricao: "Supermercado",
    categoriaId: "cat-1",
    formaPagamentoId: "forma-1",
    valor: 100,
    respType: "member" as const,
    respMemberId: "membro-1",
  };

  it("aceita um lançamento individual válido", () => {
    expect(validarLancamento(base)).toBeNull();
  });

  it("aplica os mesmos limites de texto do banco (0018)", () => {
    expect(validarLancamento({ ...base, descricao: "x".repeat(200) })).toBeNull();
    expect(validarLancamento({ ...base, descricao: "x".repeat(201) })).toBe("A descrição pode ter até 200 caracteres.");
    expect(validarLancamento({ ...base, obs: "x".repeat(2001) })).toBe("A observação pode ter até 2000 caracteres.");
    expect(validarLancamento({ ...base, fornecedor: "x".repeat(201) })).toBe("O fornecedor pode ter até 200 caracteres.");
    expect(validarLancamento({ ...base, conta: "x".repeat(201) })).toMatch(/até 200 caracteres/);
  });

  it("barra data fora de 2000–2100 ou mal formada, com mensagem clara (0018)", () => {
    const msg = "Informe uma data entre os anos 2000 e 2100.";
    expect(validarLancamento({ ...base, data: "2000-01-01" })).toBeNull();
    expect(validarLancamento({ ...base, data: "2100-12-31" })).toBeNull();
    expect(validarLancamento({ ...base, data: "1999-12-31" })).toBe(msg);
    expect(validarLancamento({ ...base, data: "2101-01-01" })).toBe(msg);
    expect(validarLancamento({ ...base, data: "20266-10-27" })).toBe(msg);
    expect(validarLancamento({ ...base, data: "27/10/2026" })).toBe(msg);
    expect(validarLancamento({ ...base, dataPagamento: "2101-01-01" })).toBe(
      "Informe uma data de pagamento entre os anos 2000 e 2100.",
    );
    expect(validarLancamento({ ...base, dataPagamento: "" })).toBeNull();
    expect(validarLancamento({ ...base, dataPagamento: "2026-10-30" })).toBeNull();
  });

  it("exige data, descrição, categoria, forma de pagamento e valor > 0", () => {
    expect(validarLancamento({ ...base, data: "" })).toBe("Informe a data.");
    expect(validarLancamento({ ...base, descricao: "  " })).toBe("Informe a descrição.");
    expect(validarLancamento({ ...base, categoriaId: "" })).toBe("Selecione uma categoria.");
    expect(validarLancamento({ ...base, formaPagamentoId: "" })).toBe("Selecione a forma de pagamento.");
    expect(validarLancamento({ ...base, valor: 0 })).toBe("Informe um valor maior que zero.");
  });

  it("individual sem responsável selecionado é inválido", () => {
    expect(validarLancamento({ ...base, respMemberId: null })).toBe("Selecione quem pagou.");
  });

  it("casal exige splitPct entre 0 e 100", () => {
    const casal = { ...base, respType: "casal" as const, respMemberId: null };
    expect(validarLancamento({ ...casal, splitPct: null })).toBe("Informe a divisão entre o casal.");
    expect(validarLancamento({ ...casal, splitPct: -1 })).toBe(
      "A divisão do casal deve ficar entre 0% e 100%.",
    );
    expect(validarLancamento({ ...casal, splitPct: 101 })).toBe(
      "A divisão do casal deve ficar entre 0% e 100%.",
    );
    expect(validarLancamento({ ...casal, splitPct: 50 })).toBeNull();
  });
});

describe("statusDaFixa", () => {
  it("débito automático que já venceu entra como pago", () => {
    expect(statusDaFixa("Débito Automático", "2026-10-05", "2026-10-09")).toBe("Pago");
  });

  it("débito automático que ainda não venceu fica a pagar", () => {
    expect(statusDaFixa("Débito Automático", "2026-10-20", "2026-10-09")).toBe("A Pagar");
  });

  it("o resto fica a pagar até alguém baixar, para nada ser dado como pago sem ser", () => {
    for (const forma of ["Boleto", "Pix", "Crédito", "Dinheiro", undefined]) {
      expect(statusDaFixa(forma, "2026-10-05", "2026-10-09")).toBe("A Pagar");
    }
  });
});
