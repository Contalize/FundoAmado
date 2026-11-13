import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ehModelo, ehSugerido, gerarCronograma, MODELOS, type ModeloProjeto } from "./modelos";

const IDS = Object.keys(MODELOS) as ModeloProjeto[];

// Códigos que existem em docs/VISAO_PRODUTO.md §8: uma fonte citada no modelo tem de estar lá.
const visao = readFileSync(new URL("../../docs/VISAO_PRODUTO.md", import.meta.url), "utf8");
const FONTES = new Set([...visao.slice(visao.indexOf("## 8. Fontes")).matchAll(/^- \[(F\d+)\]/gm)].map((m) => m[1]));

describe("MODELOS", () => {
  it("a §8 foi lida (senão o teste de fonte passaria sem conferir nada)", () => {
    expect(FONTES.has("F3")).toBe(true);
    expect(FONTES.has("F22")).toBe(true);
  });

  it("chave única entre todos os modelos, com o prefixo do modelo e até 60 caracteres", () => {
    const todas = IDS.flatMap((id) => [...MODELOS[id].etapas, ...MODELOS[id].tarefas].map((x) => [id, x.chave]));
    expect(new Set(todas.map(([, c]) => c)).size).toBe(todas.length);
    for (const [id, chave] of todas) {
      expect(chave).toMatch(new RegExp(`^${id}\\.[a-z0-9-]+$`));
      expect(chave.length).toBeLessThanOrEqual(60);
    }
  });

  describe.each(IDS)("%s", (id) => {
    const { nome, etapas, tarefas } = MODELOS[id];
    const etapaPorChave = new Map(etapas.map((e) => [e.chave, e]));

    it("cabe nos limites do banco (≤ 20 etapas, ≤ 80 tarefas, nome ≤ 80, título ≤ 120)", () => {
      expect(etapas.length).toBeGreaterThan(0);
      expect(etapas.length).toBeLessThanOrEqual(20);
      expect(tarefas.length).toBeGreaterThan(0);
      expect(tarefas.length).toBeLessThanOrEqual(80);
      for (const e of etapas) {
        expect(e.nome.trim()).toBe(e.nome);
        expect(e.nome.length).toBeGreaterThan(0);
        expect(e.nome.length).toBeLessThanOrEqual(80);
      }
      for (const t of tarefas) {
        expect(t.titulo.trim()).toBe(t.titulo);
        expect(t.titulo.length).toBeGreaterThan(0);
        expect(t.titulo.length).toBeLessThanOrEqual(120);
      }
    });

    it("toda tarefa aponta para etapa do modelo (ou nenhuma) e vence até o fim dela", () => {
      for (const t of tarefas) {
        if (t.etapa === null) continue;
        const etapa = etapaPorChave.get(t.etapa);
        expect(etapa, t.chave).toBeDefined();
        expect(t.diasAntes, t.chave).toBeGreaterThanOrEqual(etapa!.diasAntes);
      }
    });

    it("etapas em ordem de calendário e dias inteiros", () => {
      for (let i = 1; i < etapas.length; i++) expect(etapas[i].diasAntes).toBeLessThanOrEqual(etapas[i - 1].diasAntes);
      for (const x of [...etapas, ...tarefas]) expect(Number.isInteger(x.diasAntes), x.chave).toBe(true);
    });

    it("linguagem neutra: nenhum papel fixo (P2)", () => {
      for (const texto of [nome, ...etapas.map((e) => e.nome), ...tarefas.map((t) => t.titulo)]) {
        expect(texto).not.toMatch(/noiv|marido|esposa/i);
      }
    });

    it("fonte é null ou um código que existe na §8", () => {
      for (const x of [...etapas, ...tarefas]) {
        if (x.fonte === null) continue;
        expect(x.fonte, x.chave).toMatch(/^F\d+$/);
        expect(FONTES.has(x.fonte), `${x.chave}: ${x.fonte}`).toBe(true);
      }
    });

    it('tem "Pedir 3 orçamentos de …", sempre como prazo sugerido', () => {
      const pedidos = tarefas.filter((t) => t.titulo.startsWith("Pedir 3 orçamentos de "));
      expect(pedidos.length).toBeGreaterThan(0);
      for (const t of pedidos) expect(t.fonte, t.chave).toBeNull();
    });
  });
});

describe("ehModelo", () => {
  it("aceita só os quatro modelos", () => {
    for (const id of ["casamento", "reforma", "imovel", "viagem"]) expect(ehModelo(id)).toBe(true);
    for (const v of ["Casamento", "outro", "toString", "", null, undefined, 1]) expect(ehModelo(v)).toBe(false);
  });
});

describe("ehSugerido", () => {
  it("sem fonte é sugerido; com fonte não; chave desconhecida não", () => {
    expect(ehSugerido("casamento", "casamento.depois")).toBe(true);
    expect(ehSugerido("casamento", "casamento.orcamentos-buffet")).toBe(true);
    expect(ehSugerido("casamento", "casamento.civil-habilitacao")).toBe(false);
    expect(ehSugerido("imovel", "imovel.credito")).toBe(false); // ~40 dias da aprovação [F21]
    expect(ehSugerido("reforma", "reforma.demolicao")).toBe(true); // ordem de F16, data nossa
    expect(ehSugerido("casamento", "reforma.demolicao")).toBe(false);
    expect(ehSugerido("viagem", "nao-existe")).toBe(false);
  });
});

describe("gerarCronograma", () => {
  const prazoDe = (lista: { chave: string; prazo: string | null }[], chave: string) =>
    lista.find((x) => x.chave === chave)?.prazo;

  it("copia chave, texto e etapa de cada entrada, na ordem do modelo", () => {
    for (const id of IDS) {
      const c = gerarCronograma(id, "2027-06-10", "2026-01-01");
      expect(c.etapas.map((e) => [e.chave, e.nome])).toEqual(MODELOS[id].etapas.map((e) => [e.chave, e.nome]));
      expect(c.tarefas.map((t) => [t.chave, t.titulo, t.etapa_chave])).toEqual(
        MODELOS[id].tarefas.map((t) => [t.chave, t.titulo, t.etapa]),
      );
    }
  });

  it("prazo = âncora menos os dias; depois da âncora quando negativo", () => {
    const c = gerarCronograma("casamento", "2027-06-10", "2026-01-01");
    expect(prazoDe(c.etapas, "casamento.12-9-meses")).toBe("2026-09-13"); // 270 dias antes
    expect(prazoDe(c.tarefas, "casamento.civil-habilitacao")).toBe("2027-04-18"); // 53 dias antes
    expect(prazoDe(c.tarefas, "casamento.entregas")).toBe("2027-08-09"); // 60 dias depois
  });

  it("prazo que cairia antes de hoje: etapa vai para hoje, tarefa fica sem prazo, e nada fica no passado", () => {
    const hoje = "2026-11-05";
    for (const id of IDS) {
      const c = gerarCronograma(id, "2026-12-01", hoje);
      for (const x of c.etapas) expect(x.prazo >= hoje, x.chave).toBe(true);
      for (const x of c.tarefas) expect(x.prazo === null || x.prazo >= hoje, x.chave).toBe(true);
    }
    const c = gerarCronograma("casamento", "2026-12-01", hoje);
    expect(prazoDe(c.etapas, "casamento.12-9-meses")).toBe(hoje);
    expect(prazoDe(c.etapas, "casamento.1-mes")).toBe(hoje); // 01/11 já passou
    expect(prazoDe(c.etapas, "casamento.civil")).toBe("2026-11-16");
    expect(prazoDe(c.tarefas, "casamento.civil-habilitacao")).toBeNull(); // 09/10 já passou
    expect(prazoDe(c.tarefas, "casamento.entregas")).toBe("2027-01-30"); // 60 dias depois
  });

  it("vira o ano contando para trás", () => {
    const c = gerarCronograma("casamento", "2027-01-10", "2026-11-05");
    expect(prazoDe(c.etapas, "casamento.1-mes")).toBe("2026-12-11");
  });

  it("âncora no próprio dia: o de 0 dias cai na âncora; com hoje = âncora, só o depois fica à frente", () => {
    const ancora = "2026-11-05";
    const c = gerarCronograma("casamento", ancora, "2026-01-01");
    expect(prazoDe(c.etapas, "casamento.semana")).toBe(ancora);

    const noDia = gerarCronograma("casamento", ancora, ancora);
    for (const x of MODELOS.casamento.etapas) {
      const gerado = noDia.etapas.find((g) => g.chave === x.chave)!;
      if (x.diasAntes >= 0) expect(gerado.prazo, x.chave).toBe(ancora);
      else expect(gerado.prazo > ancora, x.chave).toBe(true);
    }
    for (const x of MODELOS.casamento.tarefas) {
      const gerado = noDia.tarefas.find((g) => g.chave === x.chave)!;
      if (x.diasAntes > 0) expect(gerado.prazo, x.chave).toBeNull();
      else if (x.diasAntes === 0) expect(gerado.prazo, x.chave).toBe(ancora);
      else expect(gerado.prazo! > ancora, x.chave).toBe(true);
    }
  });
});
