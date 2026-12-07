import { describe, expect, it } from "vitest";
import { camposAlterados, descreverEvento, resumoDoRegistro } from "./auditoria";
import { fmtBRL } from "./format";

describe("descreverEvento", () => {
  it("verbo, tipo do registro e o nome dele", () => {
    expect(descreverEvento({ tabela: "lancamentos", acao: "DELETE", titulo: "Mercado" })).toBe(
      "Excluiu lançamento “Mercado”",
    );
    expect(descreverEvento({ tabela: "contas", acao: "INSERT", titulo: "Nubank" })).toBe("Criou conta “Nubank”");
  });

  it("sem nome nem rótulo conhecido, não inventa", () => {
    expect(descreverEvento({ tabela: "orcamentos", acao: "UPDATE", titulo: null })).toBe("Alterou orçamento");
    expect(descreverEvento({ tabela: "outra_tabela", acao: "UPDATE", titulo: null })).toBe("Alterou outra_tabela");
  });
});

describe("camposAlterados", () => {
  it("mostra antes → depois dos campos legíveis", () => {
    expect(
      camposAlterados({ acao: "UPDATE", antes: { valor: 100, status_pagamento: "A Pagar" }, depois: { valor: 120, status_pagamento: "Pago" } }),
    ).toEqual(["valor: 100 → 120", "situação: A Pagar → Pago"]);
  });

  it("o local do lançamento aparece como “onde foi”; na cotação de projeto segue “fornecedor”", () => {
    const mudanca = { acao: "UPDATE" as const, antes: { fornecedor: "iFood" }, depois: { fornecedor: "Rappi" } };
    expect(camposAlterados({ ...mudanca, tabela: "lancamentos" })).toEqual(["onde foi: iFood → Rappi"]);
    expect(camposAlterados({ ...mudanca, tabela: "projeto_fornecedores" })).toEqual(["fornecedor: iFood → Rappi"]);
  });

  it("referência (uuid) vira só o nome do campo, sem mostrar o id", () => {
    const antigo = "11111111-1111-4111-8111-111111111111";
    const novo = "22222222-2222-4222-8222-222222222222";
    expect(camposAlterados({ acao: "UPDATE", antes: { conta_id: antigo }, depois: { conta_id: novo } })).toEqual(["conta"]);
  });

  it("vazio, booleano e responsável (dois campos viram uma linha)", () => {
    expect(
      camposAlterados({
        acao: "UPDATE",
        antes: { obs: null, arquivada: false, resp_type: "casal", resp_member_id: null },
        depois: { obs: "x", arquivada: true, resp_type: "member", resp_member_id: "22222222-2222-4222-8222-222222222222" },
      }),
    ).toEqual(["observação: vazio → x", "arquivada: não → sim", "responsável: casal → individual"]);
  });

  it("criar e excluir não listam campos", () => {
    expect(camposAlterados({ acao: "INSERT", antes: null, depois: { valor: 1 } })).toEqual([]);
    expect(camposAlterados({ acao: "DELETE", antes: { valor: 1 }, depois: null })).toEqual([]);
  });
});

describe("divisão da casa (0020)", () => {
  it("acerto, quem pagou (só o nome do campo: é uma referência) e a parte de cada um", () => {
    expect(descreverEvento({ tabela: "acertos", acao: "INSERT", titulo: null })).toBe("Criou acerto");
    expect(
      camposAlterados({
        acao: "UPDATE",
        antes: { pago_por: null, parte_pct: 50 },
        depois: { pago_por: "22222222-2222-4222-8222-222222222222", parte_pct: 60 },
      }),
    ).toEqual(["quem pagou", "parte na divisão: 50 → 60"]);
  });
});

describe("catálogo, despensa e casa (0023 / 0024)", () => {
  it("traduz tabelas e campos de despensa e catálogo no histórico de auditoria", () => {
    expect(descreverEvento({ tabela: "pantry_items", acao: "UPDATE", titulo: "Leite Integral" })).toBe(
      "Alterou item da despensa “Leite Integral”",
    );
    expect(descreverEvento({ tabela: "products_catalog", acao: "INSERT", titulo: "Café" })).toBe(
      "Criou produto do catálogo “Café”",
    );
    expect(
      camposAlterados({
        acao: "UPDATE",
        antes: { quantity: 2, last_paid_price: 5.5, invoice_path: null },
        depois: { quantity: 0, last_paid_price: 5.9, invoice_path: "h/inv/nota.pdf" },
      }),
    ).toEqual(["quantidade: 2 → 0", "último preço: 5.5 → 5.9", "nota fiscal"]);
  });
});

describe("camposAlterados: comprovante", () => {
  it("mostra só que o comprovante mudou, sem o caminho do arquivo", () => {
    expect(camposAlterados({ acao: "UPDATE", antes: { anexo_path: null }, depois: { anexo_path: "h/l/arq.jpg" } })).toEqual([
      "comprovante",
    ]);
  });
});

describe("resumoDoRegistro", () => {
  it("valor e data ao criar ou excluir", () => {
    // fmtBRL usa espaço não separável depois do "R$": compara com a própria função.
    expect(resumoDoRegistro({ acao: "DELETE", antes: { valor: 100, data: "2026-10-01" }, depois: null })).toEqual([
      fmtBRL(100),
      "01/10/2026",
    ]);
    expect(resumoDoRegistro({ acao: "INSERT", antes: null, depois: { valor: 12.5 } })).toEqual([fmtBRL(12.5)]);
  });

  it("alteração não repete o resumo, e registro sem valor fica vazio", () => {
    expect(resumoDoRegistro({ acao: "UPDATE", antes: { valor: 1 }, depois: { valor: 2 } })).toEqual([]);
    expect(resumoDoRegistro({ acao: "DELETE", antes: { nome: "Nubank" }, depois: null })).toEqual([]);
  });
});

describe("cartões, receitas fixas e pets (0028 / 0029 / 0031)", () => {
  it("traduz os novos nomes de tabela no histórico de auditoria", () => {
    expect(descreverEvento({ tabela: "cartoes", acao: "INSERT", titulo: "Nubank" })).toBe("Criou cartão “Nubank”");
    expect(descreverEvento({ tabela: "receitas_fixas", acao: "UPDATE", titulo: "Salário" })).toBe(
      "Alterou receita fixa “Salário”",
    );
    expect(descreverEvento({ tabela: "pets", acao: "DELETE", titulo: "Mel" })).toBe("Excluiu pet “Mel”");
  });
});
