import { describe, expect, it } from "vitest";
import {
  avisoExclusao,
  categoriaSugerida,
  gastoPorProjeto,
  modeloDaChave,
  painelDoProjeto,
  periodoInvalido,
  planoDePagamento,
  prazoPassou,
  prazoSugerido,
  projetoServeAoEscopo,
  projetosDoPeriodo,
  proximaEtapaPorProjeto,
  resumoDoPlano,
  situacaoDasCotacoes,
  temTarefaParaConferir,
} from "./projetos";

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

describe("planoDePagamento", () => {
  type Resultado = ReturnType<typeof planoDePagamento>;
  const plano = (args: Partial<Parameters<typeof planoDePagamento>[0]>) =>
    planoDePagamento({ total: 100, sinal: 0, dataSinal: null, parcelas: 1, primeiroVencimento: "2026-12-10", ...args });
  const datas = (r: Resultado) => (r.ok ? r.parcelas.map((p) => p.data) : r.erro);
  const valores = (r: Resultado) => (r.ok ? r.parcelas.map((p) => p.valor) : r.erro);
  const somaEmCentavos = (r: Resultado) => (r.ok ? r.parcelas.reduce((s, p) => s + Math.round(p.valor * 100), 0) : NaN);

  it("sem sinal, 1 parcela: o total no primeiro vencimento", () => {
    expect(plano({ total: 1500 })).toEqual({ ok: true, parcelas: [{ data: "2026-12-10", valor: 1500 }] });
  });

  it("sem sinal, N parcelas: sobra de centavos na 1ª, mês a mês, virando o ano", () => {
    const r = plano({ total: 100, parcelas: 3 });
    expect(valores(r)).toEqual([33.34, 33.33, 33.33]);
    expect(datas(r)).toEqual(["2026-12-10", "2027-01-10", "2027-02-10"]);
  });

  it("a soma fecha o total exato em centavos, toda a sobra na 1ª", () => {
    const r = plano({ total: 1000.01, parcelas: 7 }); // 100001 = 7 × 14285 + 6
    expect(somaEmCentavos(r)).toBe(100001);
    expect(valores(r)).toEqual([142.91, 142.85, 142.85, 142.85, 142.85, 142.85, 142.85]);
  });

  it("com sinal: o sinal primeiro, na data dele, e o restante parcelado", () => {
    const r = plano({ total: 10000, sinal: 3000, dataSinal: "2026-11-04", parcelas: 4, primeiroVencimento: "2026-12-05" });
    expect(r).toEqual({
      ok: true,
      parcelas: [
        { data: "2026-11-04", valor: 3000 },
        { data: "2026-12-05", valor: 1750 },
        { data: "2027-01-05", valor: 1750 },
        { data: "2027-02-05", valor: 1750 },
        { data: "2027-03-05", valor: 1750 },
      ],
    });
  });

  it("com sinal e centavos quebrados: o restante é que se divide", () => {
    const r = plano({ total: 1000, sinal: 0.01, dataSinal: "2026-11-04", parcelas: 3 });
    expect(valores(r)).toEqual([0.01, 333.33, 333.33, 333.33]);
    expect(somaEmCentavos(r)).toBe(100000);
  });

  it("só sinal: sem parcelas, e o primeiro vencimento nem é olhado", () => {
    const soSinal = { ok: true, parcelas: [{ data: "2026-11-04", valor: 5000 }] };
    expect(plano({ total: 5000, sinal: 5000, dataSinal: "2026-11-04", parcelas: 0, primeiroVencimento: "" })).toEqual(
      soSinal,
    );
    expect(plano({ total: 5000, sinal: 5000, dataSinal: "2026-11-04", parcelas: 3 })).toEqual(soSinal);
  });

  it("dia 31 cai no último dia dos meses curtos (fevereiro inclusive) e volta a 31 depois", () => {
    expect(datas(plano({ parcelas: 4, primeiroVencimento: "2026-01-31" }))).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
      "2026-04-30",
    ]);
  });

  it("dia 31 virando o ano, com fevereiro bissexto", () => {
    expect(datas(plano({ parcelas: 3, primeiroVencimento: "2027-12-31" }))).toEqual([
      "2027-12-31",
      "2028-01-31",
      "2028-02-29",
    ]);
  });

  it("dia 30 em fevereiro vira o último dia de fevereiro", () => {
    expect(datas(plano({ parcelas: 4, primeiroVencimento: "2026-11-30" }))).toEqual([
      "2026-11-30",
      "2026-12-30",
      "2027-01-30",
      "2027-02-28",
    ]);
  });

  it("48 pagamentos é o limite (sinal + 47 parcelas)", () => {
    const r = plano({ total: 4800, sinal: 100, dataSinal: "2026-11-04", parcelas: 47 });
    expect(r.ok && r.parcelas.length).toBe(48);
    expect(somaEmCentavos(r)).toBe(480000);
  });

  it("recusa 49 pagamentos, com ou sem sinal", () => {
    const erro = { ok: false, erro: "Até 48 pagamentos." };
    expect(plano({ total: 4900, sinal: 100, dataSinal: "2026-11-04", parcelas: 48 })).toEqual(erro);
    expect(plano({ total: 4900, parcelas: 49 })).toEqual(erro);
  });

  it("recusa total inválido: zero, negativo, 3 casas, não número", () => {
    const erro = { ok: false, erro: "Informe um total maior que zero, com até 2 casas." };
    expect(plano({ total: 0 })).toEqual(erro);
    expect(plano({ total: -10 })).toEqual(erro);
    expect(plano({ total: 100.005 })).toEqual(erro);
    expect(plano({ total: NaN })).toEqual(erro);
    expect(plano({ total: 100.1 }).ok).toBe(true);
  });

  it("recusa sinal negativo, com 3 casas ou maior que o total", () => {
    const invalido = { ok: false, erro: "Informe um sinal de zero ou mais, com até 2 casas." };
    expect(plano({ sinal: -1, dataSinal: "2026-11-04" })).toEqual(invalido);
    expect(plano({ sinal: 10.005, dataSinal: "2026-11-04" })).toEqual(invalido);
    expect(plano({ total: 100, sinal: 100.01, dataSinal: "2026-11-04" })).toEqual({
      ok: false,
      erro: "O sinal não pode passar do total.",
    });
  });

  it("sinal exige data válida entre 2000 e 2100", () => {
    const erro = { ok: false, erro: "Informe a data do sinal, entre os anos 2000 e 2100." };
    for (const dataSinal of [null, "", "2026-02-30", "1999-12-31", "04/11/2026"]) {
      expect(plano({ sinal: 30, dataSinal })).toEqual(erro);
    }
  });

  it("recusa número de parcelas negativo ou quebrado", () => {
    const erro = { ok: false, erro: "Informe um número inteiro de parcelas." };
    expect(plano({ parcelas: -1 })).toEqual(erro);
    expect(plano({ parcelas: 2.5 })).toEqual(erro);
  });

  it("restante sem parcelas é erro", () => {
    const erro = { ok: false, erro: "Informe em quantas parcelas fica o restante." };
    expect(plano({ total: 100, sinal: 30, dataSinal: "2026-11-04", parcelas: 0 })).toEqual(erro);
    expect(plano({ parcelas: 0 })).toEqual(erro);
  });

  it("recusa parcela de zero centavo", () => {
    expect(plano({ total: 0.02, parcelas: 3 })).toEqual({
      ok: false,
      erro: "Cada parcela precisa ser de pelo menos R$ 0,01.",
    });
  });

  it("primeiro vencimento precisa ser data válida entre 2000 e 2100", () => {
    const erro = { ok: false, erro: "Informe o primeiro vencimento, entre os anos 2000 e 2100." };
    for (const d of ["", "2026-13-01", "2026-04-31", "2026-00-10", "1999-12-10", "2101-01-01", "10/12/2026", "20261-01-01"]) {
      expect(plano({ primeiroVencimento: d })).toEqual(erro);
    }
  });

  it("recusa parcelas que passariam do ano 2100", () => {
    expect(plano({ parcelas: 12, primeiroVencimento: "2100-06-10" })).toEqual({
      ok: false,
      erro: "As parcelas passam do ano 2100.",
    });
    expect(plano({ parcelas: 7, primeiroVencimento: "2100-06-10" }).ok).toBe(true); // a 7ª cai em 2100-12-10
  });
});

describe("situacaoDasCotacoes", () => {
  const cot = (id: string, item: string, status = "Pendente") => ({ id, item, status });
  const lanc = (cotacao_id: string | null, valor: number, status_pagamento = "A Pagar") => ({
    cotacao_id,
    status_pagamento,
    valor,
  });
  const zerado = { escolhida: null, parcelasAPagar: 0, parcelasPagas: 0, valorAPagar: 0, valorPago: 0 };

  it("item sem escolha: nenhuma cotação escolhida e nada a pagar", () => {
    expect(situacaoDasCotacoes([cot("a", "Buffet"), cot("b", "Buffet")], [])).toEqual([{ item: "buffet", ...zerado }]);
  });

  it("com escolha: conta parcelas pagas e a pagar; ignora lançamento sem cotação ou de outra", () => {
    const s = situacaoDasCotacoes(
      [cot("a", "Buffet", "Recusada"), cot("b", "Buffet", "Aprovada")],
      [lanc("b", 3000, "Pago"), lanc("b", 3500), lanc("b", 3500), lanc(null, 999), lanc("outra", 50)],
    );
    expect(s).toEqual([
      { item: "buffet", escolhida: "b", parcelasAPagar: 2, parcelasPagas: 1, valorAPagar: 7000, valorPago: 3000 },
    ]);
  });

  it("'Aprovada' sem lançamento (fluxo antigo) é escolhida, com 0 parcelas", () => {
    expect(situacaoDasCotacoes([cot("a", "Som"), cot("b", "Som", "Aprovada")], [])).toEqual([
      { item: "som", ...zerado, escolhida: "b" },
    ]);
  });

  it("cotação com lançamento é escolhida mesmo sem status 'Aprovada'", () => {
    expect(situacaoDasCotacoes([cot("a", "Som"), cot("b", "Som")], [lanc("b", 800)])[0].escolhida).toBe("b");
  });

  it("trocou depois de pagar o sinal: escolhida é a com parcela a pagar; o sinal pago continua no item", () => {
    const s = situacaoDasCotacoes(
      [cot("a", "Buffet"), cot("b", "Buffet", "Aprovada")],
      [lanc("a", 1000, "Pago"), lanc("b", 2000), lanc("b", 2000)],
    );
    expect(s).toEqual([
      { item: "buffet", escolhida: "b", parcelasAPagar: 2, parcelasPagas: 1, valorAPagar: 4000, valorPago: 1000 },
    ]);
  });

  it("grafia diferente do mesmo item (\"Buffet\" e \"buffet \") é um item só", () => {
    const s = situacaoDasCotacoes([cot("a", "Buffet"), cot("b", "buffet ", "Aprovada")], [lanc("b", 500)]);
    expect(s).toEqual([
      { item: "buffet", escolhida: "b", parcelasAPagar: 1, parcelasPagas: 0, valorAPagar: 500, valorPago: 0 },
    ]);
  });

  it("acento conta, como no banco (lower(item) não tira acento)", () => {
    const s = situacaoDasCotacoes([cot("a", "Decoração"), cot("b", "Decoracao")], []);
    expect(s.map((i) => i.item)).toEqual(["decoração", "decoracao"]);
  });

  it("ordem do primeiro aparecimento do item", () => {
    const s = situacaoDasCotacoes([cot("a", "Som"), cot("b", "Buffet"), cot("c", " SOM")], []);
    expect(s.map((i) => i.item)).toEqual(["som", "buffet"]);
  });

  it("soma em centavos (0,10 + 0,20 = 0,30)", () => {
    const s = situacaoDasCotacoes([cot("a", "Doces")], [lanc("a", 0.1, "Pago"), lanc("a", 0.2, "Pago")]);
    expect(s[0].valorPago).toBe(0.3);
  });
});

describe("resumoDoPlano", () => {
  // o Intl separa "R$" do número com espaço não separável
  const resumo = (...args: Parameters<typeof resumoDoPlano>) => resumoDoPlano(...args).replace(/ /g, " ");

  it("uma parcela: valor e dia", () => {
    expect(resumo([{ data: "2026-12-04", valor: 4500 }], false)).toBe("1 × R$ 4.500,00 em 04/12");
  });

  it("sinal + parcelas iguais", () => {
    const pagamentos = [
      { data: "2026-11-10", valor: 1000 },
      ...["2026-12-10", "2027-01-10", "2027-02-10", "2027-03-10", "2027-04-10"].map((data) => ({ data, valor: 700 })),
    ];
    expect(resumo(pagamentos, true)).toBe("Sinal R$ 1.000,00 em 10/11 + 5 × R$ 700,00 a partir de 10/12");
  });

  it("sobra dos centavos na 1ª parcela aparece à parte", () => {
    const plano = planoDePagamento({ total: 1000, sinal: 0, dataSinal: null, parcelas: 3, primeiroVencimento: "2026-12-10" });
    expect(plano.ok && resumo(plano.parcelas, false)).toBe("1 × R$ 333,34 + 2 × R$ 333,33 a partir de 10/12");
  });

  it("só o sinal (cobre o total)", () => {
    expect(resumo([{ data: "2026-11-10", valor: 800 }], true)).toBe("Sinal R$ 800,00 em 10/11");
  });
});

describe("categoriaSugerida", () => {
  const cat = (id: string, nome: string, nivel1 = "Despesa Variável", nivel2 = "Geral") => ({ id, nome, nivel1, nivel2 });
  const lista = [
    cat("cond", "Moradia - Condomínio", "Despesa Fixa", "Moradia"),
    cat("manut", "Moradia - Manutenção", "Despesa Variável", "Moradia"),
    cat("buffet", "Casamento - Buffet", "Despesa Variável", "Casamento"),
    cat("outros", "Outros"),
  ];

  it("a do último gasto do projeto vem primeiro", () => {
    expect(categoriaSugerida(lista, "outros")).toBe("outros");
  });

  it("sem gasto no projeto: Casa/Moradia fora de Despesa Fixa", () => {
    expect(categoriaSugerida(lista, null)).toBe("manut");
  });

  it("última que não é de despesa (ou sumiu) não vale", () => {
    expect(categoriaSugerida(lista, "receita-salario")).toBe("manut");
  });

  it("só Moradia fixa: fica com ela", () => {
    expect(categoriaSugerida([lista[0], lista[3]], null)).toBe("cond");
  });

  it("\"Casamento\" não é Casa; sem Casa/Moradia, nenhuma", () => {
    expect(categoriaSugerida([lista[2], lista[3]], null)).toBe("");
  });

  it("grupo Casa pelo nivel2", () => {
    expect(categoriaSugerida([lista[3], cat("tinta", "Tinta", "Despesa Variável", "Casa")], null)).toBe("tinta");
  });
});

describe("modeloDaChave e prazoSugerido", () => {
  it("o modelo sai do prefixo da chave; feito à mão ou chave estranha, nenhum", () => {
    expect(modeloDaChave("reforma.cacamba")).toBe("reforma");
    expect(modeloDaChave("viagem.seguro")).toBe("viagem");
    for (const chave of [null, undefined, "", "festa.espaco", "Casamento.espaco"]) {
      expect(modeloDaChave(chave), String(chave)).toBeNull();
    }
  });

  it("sugerido só quando a entrada do modelo não tem fonte", () => {
    expect(prazoSugerido("casamento.teto")).toBe(true); // fonte null
    expect(prazoSugerido("casamento.espaco")).toBe(false); // F3
    expect(prazoSugerido("imovel.credito")).toBe(false); // F21
    expect(prazoSugerido("casamento.nao-existe")).toBe(false);
    expect(prazoSugerido(null)).toBe(false);
    expect(prazoSugerido(undefined)).toBe(false);
  });
});

describe("temTarefaParaConferir", () => {
  const t =(extra: Partial<{ modelo_chave: string | null; status: "Pendente" | "Concluída" | "Em andamento"; prazo: string | null; created_at: string }>) => ({
    modelo_chave: "casamento.teto",
    status: "Pendente" as const,
    prazo: "2026-11-05",
    created_at: "2026-11-05T15:00:00+00:00",
    ...extra,
  });

  it("gerada, pendente e sem prazo ou com o prazo do dia em que nasceu (ou antes): convida", () => {
    expect(temTarefaParaConferir([t({})])).toBe(true);
    expect(temTarefaParaConferir([t({ prazo: "2026-11-01" })])).toBe(true);
    expect(temTarefaParaConferir([t({ prazo: null })])).toBe(true); // o prazo já tinha passado (0026)
  });

  it("prazo depois do dia em que nasceu, já mexida ou feita à mão: não convida", () => {
    expect(temTarefaParaConferir([t({ prazo: "2026-11-06" })])).toBe(false);
    expect(temTarefaParaConferir([t({ status: "Concluída" }), t({ status: "Em andamento" })])).toBe(false);
    expect(temTarefaParaConferir([t({ modelo_chave: null }), t({ modelo_chave: null, prazo: null })])).toBe(false);
    expect(temTarefaParaConferir([])).toBe(false);
  });

  it("o dia de criação é o de Brasília, não o UTC", () => {
    // criada às 23h do dia 5 em Brasília (02h UTC do dia 6): prazo do dia 6 não nasceu "de hoje"
    expect(temTarefaParaConferir([t({ prazo: "2026-11-06", created_at: "2026-11-06T02:00:00+00:00" })])).toBe(false);
    expect(temTarefaParaConferir([t({ prazo: "2026-11-05", created_at: "2026-11-06T02:00:00+00:00" })])).toBe(true);
  });
});

describe("painelDoProjeto", () => {
  const HOJE = "2026-11-05";
  // o Intl separa "R$" do número com espaço não separável
  const brl = (s: string) => s.replace(/ /g, " ");
  const vazio = { cotacoes: [], parcelas: [], lancamentos: [], tarefas: [], orcamento: 0, hoje: HOJE };
  const painel = (extra: Partial<Parameters<typeof painelDoProjeto>[0]>) => painelDoProjeto({ ...vazio, ...extra });
  const cot = (id: string, item: string, valor: number, status = "Pendente") => ({ id, item, valor, status });
  const conta = (id: string, data_pagamento: string | null, extra: object = {}) => ({
    id,
    descricao: `Conta ${id}`,
    valor: 100,
    tipo: "Despesa" as const,
    status_pagamento: "A Pagar" as const,
    data_pagamento,
    ...extra,
  });
  const tarefa = (id: string, prazo: string | null, extra: object = {}) => ({
    id,
    titulo: `Tarefa ${id}`,
    status: "Pendente" as const,
    prazo,
    prioridade: "Média" as const,
    modelo_chave: null,
    ...extra,
  });

  it("tudo vazio: nenhum bloco e sem progresso", () => {
    expect(painel({})).toEqual({
      decidir: { itens: [], mais: 0 },
      vence: { itens: [], mais: 0, total: 0 },
      tarefas: { itens: [], mais: 0 },
      progresso: null,
    });
  });

  describe("para decidir", () => {
    it("item com 2+ cotações e nenhuma escolhida, com o nome como digitado e a faixa de valores", () => {
      const p = painel({
        cotacoes: [cot("a", "Buffet ", 8000), cot("b", "buffet", 9500), cot("c", "Buffet", 12000), cot("d", "Som", 900)],
      });
      expect(p.decidir.itens.map((d) => ({ ...d, detalhe: brl(d.detalhe) }))).toEqual([
        { item: "Buffet", cotacao: "a", detalhe: "3 cotações · de R$ 8.000,00 a R$ 12.000,00" },
      ]); // "Som" tem uma cotação só: não há o que comparar
    });

    it("mesmo valor nas cotações: um valor só, sem \"de X a X\"", () => {
      expect(brl(painel({ cotacoes: [cot("a", "Doces", 500), cot("b", "Doces", 500)] }).decidir.itens[0].detalhe)).toBe(
        "2 cotações · R$ 500,00",
      );
    });

    it("com uma escolhida (Aprovada) ou parcela a pagar em curso, não entra", () => {
      const p = painel({
        cotacoes: [cot("a", "Buffet", 1, "Aprovada"), cot("b", "Buffet", 2, "Recusada"), cot("c", "Som", 1), cot("d", "Som", 2)],
        // Som: escolha desfeita, mas a parcela com comprovante ficou a pagar (resolver antes de escolher de novo)
        parcelas: [{ cotacao_id: "c", status_pagamento: "A Pagar", valor: 1 }],
      });
      expect(p.decidir.itens).toEqual([]);
    });

    it("escolha desfeita depois de pagar o sinal: volta a ser decisão", () => {
      const p = painel({
        cotacoes: [cot("a", "Buffet", 1000), cot("b", "Buffet", 2000)],
        parcelas: [{ cotacao_id: "a", status_pagamento: "Pago", valor: 300 }],
      });
      expect(p.decidir.itens.map((d) => d.item)).toEqual(["Buffet"]);
    });

    it("sem a 0021 (parcelas null) continua: decide pelo status", () => {
      const p = painel({ cotacoes: [cot("a", "Som", 1), cot("b", "Som", 2)], parcelas: null });
      expect(p.decidir.itens.map((d) => d.item)).toEqual(["Som"]);
    });
  });

  describe("vence", () => {
    it("só despesa a pagar com vencimento até 30 dias; atrasadas primeiro, em tom neutro", () => {
      const p = painel({
        lancamentos: [
          conta("hoje", HOJE),
          conta("depois", "2026-12-05"), // hoje + 30: entra
          conta("longe", "2026-12-06"), // passa dos 30 dias
          conta("atrasada", "2026-10-20"),
          conta("sem-data", null), // sem vencimento: fica de fora, como no Início
          conta("paga", "2026-11-01", { status_pagamento: "Pago" }),
          conta("receita", "2026-11-01", { tipo: "Receita" }),
        ],
      });
      expect(p.vence.itens.map((v) => [v.id, v.detalhe])).toEqual([
        ["atrasada", "venceu em 20/10"],
        ["hoje", "vence hoje"],
        ["depois", "vence em 05/12"],
      ]);
      expect(p.vence.total).toBe(300);
    });

    it("de outro ano, a data leva o ano", () => {
      const p = painel({ lancamentos: [conta("velha", "2025-12-20")] });
      expect(p.vence.itens[0].detalhe).toBe("venceu em 20/12/2025");
    });

    it("até 4 à vista e o resto em \"e mais N\"; o total soma todas, em centavos", () => {
      const datas = ["2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09", "2026-11-10", "2026-11-11"];
      const p = painel({ lancamentos: datas.map((d, i) => conta(String(i), d, { valor: 0.1 })) });
      expect(p.vence.itens).toHaveLength(4);
      expect(p.vence.mais).toBe(2);
      expect(p.vence.total).toBe(0.6);
    });
  });

  describe("próximas tarefas", () => {
    it("as não concluídas por prazo (sem prazo por último), com a prioridade desempatando", () => {
      const p = painel({
        tarefas: [
          tarefa("sem", null),
          tarefa("baixa", "2026-11-20", { prioridade: "Baixa" }),
          tarefa("alta", "2026-11-20", { prioridade: "Alta" }),
          tarefa("passou", "2026-11-01"),
          tarefa("hoje", HOJE, { status: "Em andamento" }),
          tarefa("feita", "2026-10-01", { status: "Concluída" }),
        ],
      });
      expect(p.tarefas.itens.map((t) => [t.id, t.detalhe])).toEqual([
        ["passou", "era para 01/11"],
        ["hoje", "hoje"],
        ["alta", "até 20/11"],
        ["baixa", "até 20/11"],
      ]);
      expect(p.tarefas.mais).toBe(1);
    });

    it("prazo de modelo sem fonte vem marcado; sem prazo, não", () => {
      const p = painel({
        tarefas: [
          tarefa("sugerido", "2027-01-10", { modelo_chave: "casamento.teto" }), // fonte null
          tarefa("com-fonte", "2027-01-11", { modelo_chave: "casamento.espaco" }), // F3
          tarefa("sem-prazo", null, { modelo_chave: "casamento.teto" }),
        ],
      });
      expect(p.tarefas.itens.map((t) => t.detalhe)).toEqual([
        "até 10/01/2027 (prazo sugerido)",
        "até 11/01/2027",
        "sem prazo",
      ]);
    });
  });

  describe("progresso", () => {
    it("tarefas feitas de todas, e contratado = soma das cotações escolhidas (Aprovadas)", () => {
      const p = painel({
        cotacoes: [cot("a", "Buffet", 8000.1, "Aprovada"), cot("b", "Buffet", 9000, "Recusada"), cot("c", "Som", 0.2, "Aprovada")],
        tarefas: [tarefa("1", null, { status: "Concluída" }), tarefa("2", null), tarefa("3", null)],
        orcamento: 50000,
      });
      expect(p.progresso).toEqual({ feitas: 1, tarefas: 3, contratado: 8000.3, orcamento: 50000 });
    });

    it("sem a 0021 não há contratado; sem tarefas e nada contratado, o bloco some", () => {
      expect(painel({ cotacoes: [cot("a", "Buffet", 8000, "Aprovada")], parcelas: null }).progresso).toBeNull();
      expect(painel({ cotacoes: [cot("a", "Buffet", 8000)], orcamento: 1000 }).progresso).toBeNull();
      expect(painel({ tarefas: [tarefa("1", null)], parcelas: null }).progresso).toEqual({
        feitas: 0,
        tarefas: 1,
        contratado: null,
        orcamento: 0,
      });
    });
  });
});

describe("projetosDoPeriodo (\"Faz parte da viagem?\")", () => {
  const viagem = {
    id: "v",
    nome: "Viagem",
    status: "Ativo" as const,
    resp_type: "casal" as const,
    resp_member_id: null,
    data_inicio: "2027-01-10",
    data_limite: "2027-01-20",
  };
  const minha = { ...viagem, id: "m", nome: "Curso", resp_type: "member" as const, resp_member_id: "m1" };

  it("só o gasto dentro do período, inclusive o primeiro e o último dia", () => {
    for (const data of ["2027-01-10", "2027-01-15", "2027-01-20"]) {
      expect(projetosDoPeriodo([viagem], data, "casal", "m1").map((p) => p.id)).toEqual(["v"]);
    }
    expect(projetosDoPeriodo([viagem], "2027-01-09", "casal", "m1")).toEqual([]);
    expect(projetosDoPeriodo([viagem], "2027-01-21", "casal", "m1")).toEqual([]);
  });

  it("mesmo escopo: projeto de todos só em gasto de todos; o seu, só em \"Só meu\" seu", () => {
    expect(projetosDoPeriodo([viagem, minha], "2027-01-12", "member", "m1").map((p) => p.id)).toEqual(["m"]);
    expect(projetosDoPeriodo([viagem, minha], "2027-01-12", "casal", "m1").map((p) => p.id)).toEqual(["v"]);
    expect(projetosDoPeriodo([minha], "2027-01-12", "member", "m2")).toEqual([]);
  });

  it("projeto concluído, sem data de início ou sem data final não é sugerido", () => {
    expect(projetosDoPeriodo([{ ...viagem, status: "Concluído" }], "2027-01-12", "casal", "m1")).toEqual([]);
    expect(projetosDoPeriodo([{ ...viagem, data_inicio: null }], "2027-01-12", "casal", "m1")).toEqual([]);
    // Antes da 0036 a coluna nem existe.
    const { data_inicio: _sem, ...semColuna } = viagem;
    void _sem;
    expect(projetosDoPeriodo([semColuna], "2027-01-12", "casal", "m1")).toEqual([]);
    expect(projetosDoPeriodo([{ ...viagem, data_limite: null }], "2027-01-12", "casal", "m1")).toEqual([]);
  });

  it("dois ao mesmo tempo: os dois, na ordem do nome", () => {
    const outra = { ...viagem, id: "a", nome: "Aniversário" };
    expect(projetosDoPeriodo([viagem, outra], "2027-01-12", "casal", "m1").map((p) => p.id)).toEqual(["a", "v"]);
  });
});

describe("periodoInvalido e projetoServeAoEscopo", () => {
  it("início depois do fim é recusado; mesmo dia, ou só uma das datas, vale", () => {
    expect(periodoInvalido("2027-01-21", "2027-01-20")).toBe("A data de início precisa ser no máximo a data final.");
    expect(periodoInvalido("2027-01-20", "2027-01-20")).toBeNull();
    expect(periodoInvalido("2027-01-20", null)).toBeNull();
    expect(periodoInvalido(null, "2027-01-20")).toBeNull();
  });

  it("o projeto serve ao lançamento só com o mesmo escopo (e, no individual, a mesma pessoa)", () => {
    expect(projetoServeAoEscopo({ resp_type: "casal", resp_member_id: null }, "casal", "m1")).toBe(true);
    expect(projetoServeAoEscopo({ resp_type: "casal", resp_member_id: null }, "member", "m1")).toBe(false);
    expect(projetoServeAoEscopo({ resp_type: "member", resp_member_id: "m1" }, "casal", "m1")).toBe(false);
    expect(projetoServeAoEscopo({ resp_type: "member", resp_member_id: "m1" }, "member", "m1")).toBe(true);
    expect(projetoServeAoEscopo({ resp_type: "member", resp_member_id: "m2" }, "member", "m1")).toBe(false);
  });
});
