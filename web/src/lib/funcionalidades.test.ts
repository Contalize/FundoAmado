import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Inventário de funcionalidades (docs/FUNCIONALIDADES.md): nada some sem aviso. Pega função apagada do código e linha
// apagada do inventário. Apagar justamente a ÚLTIMA linha não deixa buraco na sequência: só a revisão pega.
// Também NÃO pega função escondida (num <details>, num menu): isso é a regra do CLAUDE.md e da revisão.
const linhas = readFileSync("docs/FUNCIONALIDADES.md", "utf8")
  .split(/\r?\n/)
  .filter((l) => /^\|\s*F\d/.test(l))
  .map((l) => {
    const [id, , , , status, , marcador] = l.split("|").slice(1, -1).map((c) => c.trim());
    const m = marcador?.match(/^`([^`]+)` » `([^`]+)`$/);
    return { id, status, arquivo: m?.[1], texto: m?.[2] };
  });

describe("inventário de funcionalidades", () => {
  it("tem os IDs em sequência, sem buraco nem repetição", () => {
    expect(linhas.length).toBeGreaterThan(0);
    expect(linhas.map((l) => l.id)).toEqual(linhas.map((_, i) => `F${String(i + 1).padStart(3, "0")}`));
  });

  it("só usa os três status", () => {
    expect(linhas.filter((l) => !["Ativo", "Movido", "Aposentado"].includes(l.status))).toEqual([]);
  });

  it("acha no código o marcador de toda função Ativa ou Movida", () => {
    const sumidas = linhas
      .filter((l) => l.status !== "Aposentado")
      .filter((l) => {
        const caminho = `src/${l.arquivo}`;
        return !l.arquivo || !l.texto || !existsSync(caminho) || !readFileSync(caminho, "utf8").includes(l.texto);
      })
      .map((l) => `${l.id}: ${l.arquivo} » ${l.texto}`);
    expect(sumidas).toEqual([]);
  });
});
