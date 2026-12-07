import { describe, expect, it } from "vitest";
import {
  CATEGORIAS_SUGERIDAS,
  categoriaDeMesmoNome,
  ehGrupoCategoria,
  formaEhCredito,
  grupoDaNova,
  nomeComPrefixo,
  nomeCurto,
  nomeDeCadastro,
  porCategoria,
  prefixoDaCategoria,
  prefixoDe,
  sugeridasQueFaltam,
} from "./cadastros";

describe("subcategoria", () => {
  it("nome curto tira o prefixo da categoria", () => {
    expect(nomeCurto("Moradia - Água")).toBe("Água");
    expect(nomeCurto("Pets")).toBe("Pets");
  });

  it("criar dentro de uma categoria põe o prefixo uma vez só", () => {
    expect(nomeComPrefixo(" Jardim ", prefixoDaCategoria("Moradia"))).toBe("Moradia - Jardim");
    expect(nomeComPrefixo("Moradia - Jardim", prefixoDaCategoria("Moradia"))).toBe("Moradia - Jardim");
    expect(nomeComPrefixo("Jardim", "")).toBe("Jardim");
  });

  it("renomear mantém a subcategoria na categoria", () => {
    expect(nomeComPrefixo("Água e esgoto", prefixoDe("Moradia - Água"))).toBe("Moradia - Água e esgoto");
    expect(nomeComPrefixo("Bichos", prefixoDe("Pets"))).toBe("Bichos");
  });

  it("recusa vazio e o que passa de 60 letras com o prefixo", () => {
    expect(nomeComPrefixo("  ", "Moradia - ")).toBeNull();
    expect(nomeComPrefixo("a".repeat(55), "Moradia - ")).toBeNull();
  });

  it("agrupa por categoria em ordem alfabética, subcategorias pelo nome curto", () => {
    const grupos = porCategoria([
      { nome: "Moradia - Luz", nivel2: "Moradia" },
      { nome: "Alimentação - Restaurante", nivel2: "Alimentação" },
      { nome: "Moradia - Água", nivel2: "Moradia" },
    ]);
    expect(grupos.map((g) => g.categoria)).toEqual(["Alimentação", "Moradia"]);
    expect(grupos[1].itens.map((c) => c.nome)).toEqual(["Moradia - Água", "Moradia - Luz"]);
  });

  it("tipo da criada no lançamento: segue investimento, senão receita ou despesa variável", () => {
    expect(grupoDaNova("Despesa", "Investimento")).toBe("Investimento");
    expect(grupoDaNova("Despesa", "Despesa Fixa")).toBe("Despesa Variável");
    expect(grupoDaNova("Despesa")).toBe("Despesa Variável");
    expect(grupoDaNova("Receita")).toBe("Receita");
  });
});

describe("nomeDeCadastro", () => {
  it("apara e junta espaços repetidos", () => {
    expect(nomeDeCadastro("  Pets   e   Veterinário ")).toBe("Pets e Veterinário");
  });

  it("recusa vazio e nome longo demais", () => {
    expect(nomeDeCadastro("   ")).toBeNull();
    expect(nomeDeCadastro("")).toBeNull();
    expect(nomeDeCadastro("a".repeat(61))).toBeNull();
    expect(nomeDeCadastro("a".repeat(60))).toBe("a".repeat(60));
  });
});

describe("ehGrupoCategoria", () => {
  it("só aceita os 4 grupos que o app entende", () => {
    for (const g of ["Despesa Fixa", "Despesa Variável", "Investimento", "Receita"]) {
      expect(ehGrupoCategoria(g)).toBe(true);
    }
    expect(ehGrupoCategoria("Qualquer coisa")).toBe(false);
    expect(ehGrupoCategoria("")).toBe(false);
    expect(ehGrupoCategoria(undefined)).toBe(false);
  });
});

describe("formaEhCredito", () => {
  it("reconhece Crédito ignorando maiúsculas e espaços", () => {
    expect(formaEhCredito("Crédito")).toBe(true);
    expect(formaEhCredito("  crédito ")).toBe(true);
    expect(formaEhCredito("Débito")).toBe(false);
  });
});

describe("categoriaDeMesmoNome (não duplica com outra grafia)", () => {
  const cats = [
    { id: "a", nome: "Transporte - Pedágio" },
    { id: "b", nome: "Farmácia" },
  ];

  it("ignora maiúsculas, acentos e espaços", () => {
    expect(categoriaDeMesmoNome(cats, "transporte -  pedagio ")?.id).toBe("a");
    expect(categoriaDeMesmoNome(cats, "FARMACIA")?.id).toBe("b");
  });

  it("nome diferente não casa (\"Pedágio\" solto não é \"Transporte - Pedágio\")", () => {
    expect(categoriaDeMesmoNome(cats, "Pedágio")).toBeUndefined();
    expect(categoriaDeMesmoNome(cats, "Farmácias")).toBeUndefined();
  });
});

describe("sugeridasQueFaltam", () => {
  it("as três sugeridas, em Transporte, quando nenhuma existe", () => {
    expect(sugeridasQueFaltam([]).map((c) => c.nome)).toEqual([
      "Transporte - Pedágio",
      "Transporte - Manutenção do carro",
      "Transporte - Seguro/IPVA",
    ]);
    expect(CATEGORIAS_SUGERIDAS.every((c) => c.nivel2 === "Transporte" && c.nivel1 === "Despesa Variável")).toBe(true);
  });

  it("pula a que já existe, com outra grafia ou dentro de outra categoria", () => {
    const faltam = sugeridasQueFaltam([{ nome: "transporte - pedagio" }, { nome: "Carro - SEGURO/IPVA" }]);
    expect(faltam.map((c) => c.nome)).toEqual(["Transporte - Manutenção do carro"]);
  });

  it("todas já existem: nada a adicionar", () => {
    expect(sugeridasQueFaltam(CATEGORIAS_SUGERIDAS)).toEqual([]);
  });
});
