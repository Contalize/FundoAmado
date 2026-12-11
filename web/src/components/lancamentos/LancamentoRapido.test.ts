import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Bug de 11/12: com o cursor na descrição, o toque em "Lançar gasto" tirava o foco, o onBlur preenchia a categoria, o
// botão descia e o clique caía no formulário. Sem DOM nos testes do projeto, esta é só a trava contra a volta: o botão
// não pode deixar o toque tirar o foco, e o texto entra no clique, antes do envio.
const fonte = readFileSync("src/components/lancamentos/LancamentoRapido.tsx", "utf8");
const botao = fonte.slice(fonte.indexOf('type="submit"'), fonte.indexOf("</button>", fonte.indexOf('type="submit"')));

describe("botão de lançar com o cursor na descrição", () => {
  it("não deixa o toque tirar o foco do campo", () => {
    expect(botao).toMatch(/onMouseDown=\{[\s\S]*?preventDefault\(\)/);
  });

  it("aplica o texto no clique, antes do envio", () => {
    expect(botao).toMatch(/onClick=\{[\s\S]*?flushSync\([\s\S]*?aplicarTexto\(/);
  });
});
