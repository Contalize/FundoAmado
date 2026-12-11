import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Bug de 11/12: com o cursor na descrição, o toque numa ação abaixo dela (lançar, forma de pagamento, conta, Detalhar)
// tirava o foco, o onBlur preenchia a categoria, tudo descia 105 px e o clique caía no formulário. Sem DOM nos testes do
// projeto, esta é só a trava contra a volta; a prova de toque está na mensagem do commit.
const fonte = readFileSync("src/components/lancamentos/LancamentoRapido.tsx", "utf8");
const abreForm = fonte.slice(fonte.indexOf("<form "), fonte.indexOf(">", fonte.indexOf("<form ")));
const corpo = (nome: string) => fonte.slice(fonte.indexOf(`function ${nome}(`), fonte.indexOf("\n  }\n", fonte.indexOf(`function ${nome}(`)));

describe("toque numa ação com o cursor na descrição", () => {
  it("o formulário todo segura o foco no pointerdown, sem cancelar o clique", () => {
    expect(abreForm).toContain("onPointerDown={segurarFoco}");
    expect(corpo("segurarFoco")).toMatch(/preventDefault\(\)/);
    expect(corpo("segurarFoco")).not.toMatch(/stopPropagation/);
  });

  it("o texto entra no clique, antes da ação tocada", () => {
    expect(abreForm).toContain("onClickCapture={textoAntesDoClique}");
    expect(corpo("textoAntesDoClique")).toMatch(/flushSync\([\s\S]*?aplicarTexto\(/);
  });

  it("fecha o teclado depois de entregar o clique, menos no microfone ao lado do campo", () => {
    expect(corpo("textoAntesDoClique")).toMatch(/parentElement\?\.contains\(e\.target\)\)\) campo\.blur\(\)/);
  });

  it("só o botão de lançar é barrado quando do texto saiu valor ou forma", () => {
    expect(corpo("textoAntesDoClique")).toMatch(/if \(conferir && [\s\S]*?type="submit"[\s\S]*?preventDefault\(\)/);
  });
});
