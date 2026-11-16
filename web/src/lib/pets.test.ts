import { describe, expect, it } from "vitest";
import { diasAte, idadeDoPet, ordenarCuidados, prazoDoCuidado, proximoDepoisDe } from "./pets";

const HOJE = "2026-11-14";

describe("idadeDoPet", () => {
  it("anos e meses, com singular e plural", () => {
    expect(idadeDoPet("2024-08-14", HOJE)).toBe("2 anos e 3 meses");
    expect(idadeDoPet("2025-11-14", HOJE)).toBe("1 ano");
    expect(idadeDoPet("2025-10-14", HOJE)).toBe("1 ano e 1 mês");
    expect(idadeDoPet("2026-06-01", HOJE)).toBe("5 meses");
    expect(idadeDoPet("2026-10-14", HOJE)).toBe("1 mês");
  });

  it("o mês só conta depois do dia do nascimento", () => {
    expect(idadeDoPet("2025-11-15", HOJE)).toBe("11 meses");
    expect(idadeDoPet("2026-10-20", HOJE)).toBe("menos de 1 mês");
  });

  it("sem nascimento ou nascimento no futuro: sem idade", () => {
    expect(idadeDoPet(null, HOJE)).toBeNull();
    expect(idadeDoPet("2026-12-01", HOJE)).toBeNull();
  });
});

describe("prazoDoCuidado", () => {
  it("atrasado, hoje, amanhã, perto (até 7 dias) e longe", () => {
    expect(prazoDoCuidado("2026-11-13", HOJE)).toEqual({ nivel: "atrasado", texto: "Atrasado há 1 dia" });
    expect(prazoDoCuidado("2026-11-01", HOJE)).toEqual({ nivel: "atrasado", texto: "Atrasado há 13 dias" });
    expect(prazoDoCuidado(HOJE, HOJE)).toEqual({ nivel: "perto", texto: "Hoje" });
    expect(prazoDoCuidado("2026-11-15", HOJE)).toEqual({ nivel: "perto", texto: "Amanhã" });
    expect(prazoDoCuidado("2026-11-21", HOJE)).toEqual({ nivel: "perto", texto: "Em 7 dias" });
    expect(prazoDoCuidado("2026-11-22", HOJE)).toEqual({ nivel: "longe", texto: "Em 8 dias" });
    expect(prazoDoCuidado(null, HOJE)).toBeNull();
  });

  it("conta dias de calendário atravessando o ano", () => {
    expect(diasAte("2027-01-01", "2026-12-31")).toBe(1);
    expect(diasAte("2027-11-14", HOJE)).toBe(365);
  });
});

describe("proximoDepoisDe", () => {
  it("soma o intervalo; sem intervalo não há próxima", () => {
    expect(proximoDepoisDe(HOJE, 365)).toBe("2027-11-14");
    expect(proximoDepoisDe("2026-12-15", 90)).toBe("2027-03-15");
    expect(proximoDepoisDe("2028-02-28", 1)).toBe("2028-02-29");
    expect(proximoDepoisDe(HOJE, null)).toBeNull();
  });
});

describe("ordenarCuidados", () => {
  it("mais urgente primeiro; sem próxima data no fim", () => {
    const lista = [
      { nome: "Banho", proximo_em: null },
      { nome: "Vermífugo", proximo_em: "2026-12-01" },
      { nome: "Antirrábica", proximo_em: "2026-11-10" },
      { nome: "V10", proximo_em: "2026-12-01" },
    ];
    expect(ordenarCuidados(lista).map((c) => c.nome)).toEqual(["Antirrábica", "V10", "Vermífugo", "Banho"]);
  });
});
