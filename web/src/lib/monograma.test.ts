import { describe, expect, it } from "vitest";
import { contraste, monograma, PALETA_MONOGRAMA } from "./monograma";

describe("monograma: marcas conhecidas", () => {
  it("reconhece o nome ignorando maiúsculas, acentos e espaços extras", () => {
    const a = monograma("Itaú");
    expect(monograma("  itau ")).toEqual(a);
    expect(monograma("ITAÚ  Personnalité").fundo).toBe(a.fundo);
    expect(a.iniciais).toBe("It");
  });

  it("acha a marca dentro do nome da conta ou do cartão, por palavra inteira", () => {
    expect(monograma("Cartão Nubank Afonso").iniciais).toBe("Nu");
    expect(monograma("Conta Banco do Brasil").iniciais).toBe("BB");
    expect(monograma("Mercado Pago").iniciais).toBe("MP");
    // "Internet" não é o Inter; "Mercado" sozinho não é o Mercado Pago.
    expect(monograma("Internet").iniciais).toBe("In");
    expect(monograma("Internet").fundo).not.toBe(monograma("Inter").fundo);
    expect(monograma("Mercado da esquina").fundo).not.toBe(monograma("Mercado Pago").fundo);
  });

  it("99Food não é o 99 (transporte), e os dois são reconhecidos", () => {
    expect(monograma("99Food").fundo).toBe(monograma("99 food").fundo);
    expect(monograma("99").iniciais).toBe("99");
    expect(monograma("99Food").iniciais).not.toBe(monograma("99").iniciais);
  });

  it("cobre os bancos, cartões e apps da lista", () => {
    const nomes = [
      "Nubank", "Itaú", "Bradesco", "Santander", "Banco do Brasil", "Inter", "Caixa", "C6", "BTG", "XP", "PicPay",
      "Mercado Pago", "Sicredi", "Sicoob", "iFood", "99Food", "Rappi", "UaiRango", "aiqfome", "Zé Delivery", "Uber", "99",
      "inDrive",
    ];
    const fundos = nomes.map((n) => monograma(n).fundo);
    // Nenhum caiu na paleta genérica: todos têm cor própria.
    for (const f of fundos) expect(PALETA_MONOGRAMA).not.toContain(f);
  });
});

describe("monograma: fora da lista", () => {
  it("iniciais de 1 a 2 letras: duas palavras dão as duas iniciais (sem 'de/da/do'); uma, as duas primeiras letras", () => {
    expect(monograma("Padaria do Zé").iniciais).toBe("PZ");
    expect(monograma("carteira").iniciais).toBe("Ca");
    expect(monograma("Ótica").iniciais).toBe("Ót");
    expect(monograma("X").iniciais).toBe("X");
    expect(monograma("   ").iniciais).toBe("?");
  });

  it("cor estável: o mesmo nome (em qualquer grafia) sempre na mesma cor da paleta", () => {
    const a = monograma("Padaria do Zé");
    expect(monograma("padaria do ze").fundo).toBe(a.fundo);
    expect(monograma("Padaria  do  Zé ").fundo).toBe(a.fundo);
    expect(PALETA_MONOGRAMA).toContain(a.fundo);
    // Nomes diferentes se espalham pela paleta (não cai tudo numa cor só).
    const cores = new Set(["Feira", "Açougue", "Posto Shell", "Carteira", "Poupança", "Sacolão", "Farmácia", "Academia"].map((n) => monograma(n).fundo));
    expect(cores.size).toBeGreaterThan(2);
  });
});

describe("monograma: contraste (WCAG AA, 4,5:1)", () => {
  it("todo fundo, de marca ou da paleta, tem texto legível", () => {
    const nomes = [
      "Nubank", "Itaú", "Bradesco", "Santander", "Banco do Brasil", "Inter", "Caixa", "C6", "BTG", "XP", "PicPay",
      "Mercado Pago", "Sicredi", "Sicoob", "iFood", "99Food", "Rappi", "UaiRango", "aiqfome", "Zé Delivery", "Uber", "99",
      "inDrive", "Feira", "Açougue", "Posto Shell", "Carteira", "Poupança", "Sacolão", "Farmácia", "Academia",
    ];
    for (const n of nomes) {
      const m = monograma(n);
      expect(contraste(m.fundo, m.texto), n).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("fundo claro (amarelo do Banco do Brasil) leva texto escuro; fundo escuro, texto branco", () => {
    expect(monograma("Banco do Brasil").texto).toBe("#22211f");
    expect(monograma("Nubank").texto).toBe("#ffffff");
  });

  it("contraste: preto no branco é 21:1", () => {
    expect(contraste("#000000", "#ffffff")).toBeCloseTo(21, 1);
  });
});
