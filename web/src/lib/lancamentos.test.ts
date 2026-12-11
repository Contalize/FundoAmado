import { describe, expect, it } from "vitest";
import {
  normalizarBusca,
  padraoDeBusca,
  dataNaFaixa,
  ehCredito,
  categoriaServeTipo,
  categoriaSugerida,
  ehDebitoAutomatico,
  gerarParcelas,
  interpretarTextoLivre,
  normalizarDescricao,
  parcelaTexto,
  statusDaFixa,
  sugestoesDeCategoria,
  sugestoesDeTexto,
  totaisDaLista,
  validarLancamento,
} from "./lancamentos";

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

  it("1ª parcela conta na data da compra, como à vista; vencimento no dia 20 do mês seguinte por padrão", () => {
    expect(parcelas[0].data).toBe("2026-09-20");
    expect(parcelas[1].data).toBe("2026-10-20");
    expect(parcelas[0].dataPagamento).toBe("2026-10-20");
    expect(parcelas[11].data).toBe("2027-08-20");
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

  it("compra no dia 31: o mês curto usa o último dia, sem pular de mês", () => {
    const datas = (compra: string) => gerarParcelas(300, 3, new Date(`${compra}T12:00:00`)).map((p) => p.data);
    expect(datas("2026-01-31")).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
    expect(datas("2027-12-31")).toEqual(["2027-12-31", "2028-01-31", "2028-02-29"]);
  });

  it("menos de 1 centavo por parcela: não parcela (a última sairia negativa) (LOG-18)", () => {
    expect(gerarParcelas(0.05, 10, new Date("2026-11-18T12:00:00"))).toEqual([]);
    expect(gerarParcelas(0.1, 10, new Date("2026-11-18T12:00:00")).map((p) => p.valor)).toEqual(Array(10).fill(0.01));
  });

  it("clampa parcelas fora de 1..48", () => {
    expect(gerarParcelas(100, 0, new Date("2026-01-01T12:00:00"))).toHaveLength(1);
    expect(gerarParcelas(100, 999, new Date("2026-01-01T12:00:00"))).toHaveLength(48);
  });

  it("nunca gera parcela final negativa nem perde centavos em valores pequenos", () => {
    const p = gerarParcelas(0.1, 10, new Date("2026-01-10T12:00:00"));
    expect(p.every((x) => x.valor > 0)).toBe(true);
    expect(Number(p.reduce((s, x) => s + x.valor, 0).toFixed(2))).toBe(0.1);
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
    expect(validarLancamento({ ...base, fornecedor: "x".repeat(201) })).toBe("“Onde foi?” pode ter até 200 caracteres.");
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
    expect(validarLancamento({ ...base, data: "2026-02-30" })).toBe(msg);
    expect(validarLancamento({ ...base, dataPagamento: "2101-01-01" })).toBe(
      "Informe uma data de pagamento entre os anos 2000 e 2100.",
    );
    expect(validarLancamento({ ...base, dataPagamento: "" })).toBeNull();
    expect(validarLancamento({ ...base, dataPagamento: "2026-10-30" })).toBeNull();
  });

  it("barra valor acima do teto do banco ou parcelamento menor que 1 centavo por parcela", () => {
    expect(validarLancamento({ ...base, valor: 1e10 })).toBe("Valor acima do limite.");
    expect(validarLancamento({ ...base, valor: 0.1, parcelas: 15 })).toBe(
      "Valor muito baixo para a quantidade de parcelas.",
    );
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
  it("débito automático e Pix Automático que já venceram entram como pago", () => {
    expect(ehDebitoAutomatico("Débito Automático")).toBe(true);
    expect(ehDebitoAutomatico("Pix Automático")).toBe(true);
    expect(ehDebitoAutomatico("Pix")).toBe(false);
    expect(statusDaFixa("Débito Automático", "2026-10-05", "2026-10-09")).toBe("Pago");
    expect(statusDaFixa("Pix Automático", "2026-10-05", "2026-10-09")).toBe("Pago");
  });

  it("débito automático e Pix Automático que ainda não venceram ficam a pagar", () => {
    expect(statusDaFixa("Débito Automático", "2026-10-20", "2026-10-09")).toBe("A Pagar");
    expect(statusDaFixa("Pix Automático", "2026-10-20", "2026-10-09")).toBe("A Pagar");
  });

  it("o resto fica a pagar até alguém baixar, para nada ser dado como pago sem ser", () => {
    for (const forma of ["Boleto", "Pix", "Crédito", "Dinheiro", undefined]) {
      expect(statusDaFixa(forma, "2026-10-05", "2026-10-09")).toBe("A Pagar");
    }
  });
});

describe("ehCredito (LOG-21)", () => {
  it("uma regra só, sem depender de acento nem de caixa", () => {
    for (const nome of ["Crédito", "Cartão de crédito", "cartao de credito", "CREDITO"]) expect(ehCredito(nome)).toBe(true);
    for (const nome of ["Débito", "Pix", "", null, undefined]) expect(ehCredito(nome)).toBe(false);
  });
});

describe("dataNaFaixa (LOG-22)", () => {
  it("aceita só data real entre 2000 e 2100, ou desde o piso pedido", () => {
    expect(dataNaFaixa("2026-02-28")).toBe(true);
    expect(dataNaFaixa("2026-02-30")).toBe(false);
    expect(dataNaFaixa("1999-12-31")).toBe(false);
    expect(dataNaFaixa("1995-05-10", "1980-01-01")).toBe(true);
    expect(dataNaFaixa(20260101 as unknown as string)).toBe(false);
  });
});

describe("interpretarTextoLivre", () => {
  const formas = [
    { id: "f-pix", nome: "Pix" },
    { id: "f-pix-auto", nome: "Pix Automático" },
    { id: "f-cred", nome: "Crédito" },
    { id: "f-deb", nome: "Débito" },
    { id: "f-deb-auto", nome: "Débito Automático" },
    { id: "f-bol", nome: "Boleto" },
    { id: "f-din", nome: "Dinheiro" },
  ];
  const categorias = [
    { id: "c-merc", nome: "Alimentação - Supermercado", nivel1: "Despesa Variável" },
    { id: "c-alug", nome: "Moradia - Aluguel", nivel1: "Despesa Fixa" },
    { id: "c-cond", nome: "Moradia - Condomínio", nivel1: "Despesa Fixa" },
    { id: "c-luz", nome: "Moradia - Luz", nivel1: "Despesa Fixa" },
    { id: "c-farm", nome: "Saúde - Farmácia", nivel1: "Despesa Variável" },
    { id: "c-transp", nome: "Transporte", nivel1: "Despesa Variável" },
    { id: "c-sal", nome: "Salário", nivel1: "Receita" },
  ];
  const porDescricao = { uber: "c-transp", padaria: "c-merc" };
  const opcoes = { formas, categorias, porDescricao, tipo: "Despesa" as const };

  it("semValor (valor já no campo): nenhum número do texto vira valor nem sai da descrição", () => {
    expect(interpretarTextoLivre("2 pães pix", { ...opcoes, semValor: true })).toMatchObject({
      descricao: "2 pães",
      valor: null,
      formaPagamentoId: "f-pix",
    });
    expect(interpretarTextoLivre("Presente R$ 50", { ...opcoes, semValor: true }).valor).toBeNull();
  });

  it("interpreta 'mercado 87,50 pix' casando forma e categoria pelo nome", () => {
    expect(interpretarTextoLivre("mercado 87,50 pix", opcoes)).toEqual({
      descricao: "Mercado",
      valor: 87.5,
      formaPagamentoId: "f-pix",
      categoriaId: "c-merc",
    });
  });

  it("com vários números, o valor é o que tem vírgula/R$; sem essa pista, não adivinha (LOG-20)", () => {
    expect(interpretarTextoLivre("2 pães 12,50 pix", opcoes)).toMatchObject({ valor: 12.5, descricao: "2 pães", formaPagamentoId: "f-pix" });
    expect(interpretarTextoLivre("3 cafés 15", opcoes)).toMatchObject({ valor: null });
    expect(interpretarTextoLivre("Luz 120 dia 5", opcoes)).toMatchObject({ valor: null });
    expect(interpretarTextoLivre("dia 5 aluguel 1200 boleto", opcoes)).toMatchObject({ valor: null, formaPagamentoId: "f-bol" });
    expect(interpretarTextoLivre("uber 23", opcoes)).toMatchObject({ valor: 23, categoriaId: "c-transp" });
    expect(interpretarTextoLivre("2 pães R$ 12", opcoes)).toMatchObject({ valor: 12, descricao: "2 pães" });
  });

  it("interpreta 'padaria 24.90' sem forma e usando histórico porDescricao", () => {
    expect(interpretarTextoLivre("padaria 24.90", opcoes)).toEqual({
      descricao: "Padaria",
      valor: 24.9,
      formaPagamentoId: null,
      categoriaId: "c-merc",
    });
  });

  it("interpreta 'R$ 1.250,00 aluguel boleto'", () => {
    expect(interpretarTextoLivre("R$ 1.250,00 aluguel boleto", opcoes)).toEqual({
      descricao: "Aluguel",
      valor: 1250,
      formaPagamentoId: "f-bol",
      categoriaId: "c-alug",
    });
  });

  it("interpreta 'uber 32,90 credito' ignorando acento na forma", () => {
    expect(interpretarTextoLivre("uber 32,90 credito", opcoes)).toEqual({
      descricao: "Uber",
      valor: 32.9,
      formaPagamentoId: "f-cred",
      categoriaId: "c-transp",
    });
  });

  it("prefere forma composta ('pix automatico' / 'debito automatico') à forma simples", () => {
    expect(interpretarTextoLivre("luz 110,40 pix automatico", opcoes)).toEqual({
      descricao: "Luz",
      valor: 110.4,
      formaPagamentoId: "f-pix-auto",
      categoriaId: "c-luz",
    });
    expect(interpretarTextoLivre("condominio 450 debito automatico", opcoes)).toEqual({
      descricao: "Condominio",
      valor: 450,
      formaPagamentoId: "f-deb-auto",
      categoriaId: "c-cond",
    });
  });

  it("respeita o tipo do lançamento ao sugerir categoria", () => {
    expect(interpretarTextoLivre("salario 5000 pix", { ...opcoes, tipo: "Despesa" }).categoriaId).toBeNull();
    expect(interpretarTextoLivre("salario 5000 pix", { ...opcoes, tipo: "Receita" }).categoriaId).toBe("c-sal");
  });
});

describe("totaisDaLista", () => {
  it("soma receita e despesa à parte e o saldo é a diferença", () => {
    expect(
      totaisDaLista([
        { tipo: "Receita", valor: 8200 },
        { tipo: "Despesa", valor: 340.1 },
        { tipo: "Despesa", valor: 0.2 },
      ]),
    ).toEqual({ receitas: 8200, despesas: 340.3, saldo: 7859.7 });
  });

  it("lista vazia dá zero e despesa maior que a receita dá saldo negativo", () => {
    expect(totaisDaLista([])).toEqual({ receitas: 0, despesas: 0, saldo: 0 });
    expect(totaisDaLista([{ tipo: "Despesa", valor: 10 }]).saldo).toBe(-10);
  });
});

describe("busca do Extrato", () => {
  it("normaliza sem acento e sem maiúscula", () => {
    expect(normalizarBusca("Pão de AÇÚCAR")).toBe("pao de acucar");
  });

  it("padrão do ilike troca vogal, c e símbolo por _, e quem tem acento no banco também casa", () => {
    expect(padraoDeBusca("  Açúcar ")).toBe("%_____r%");
    expect(padraoDeBusca("Netflix 2")).toBe("%n_tfl_x_2%");
    // Nada que tenha sentido no ilike ou no .or() do PostgREST passa.
    expect(padraoDeBusca("50%_a\\b,(c)")).toBe("%50____b____%");
    expect(padraoDeBusca("   ")).toBeNull();
  });
});
