import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { avisar, EVENTO_AVISO, type Aviso } from "./avisos";

// O teste roda em Node, sem navegador: um EventTarget faz o papel de `window` para o evento do aviso.
describe("avisar", () => {
  let recebidos: Aviso[];
  const ouvir = (e: Event) => recebidos.push((e as CustomEvent<Aviso>).detail);

  beforeEach(() => {
    recebidos = [];
    vi.stubGlobal("window", new EventTarget());
    window.addEventListener(EVENTO_AVISO, ouvir);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("a confirmação com ✓ leva o Desfazer junto, e tocar nele chama a mesma função", () => {
    const desfazer = vi.fn();
    avisar("Lançado: Padaria · R$ 45,90.", { rotulo: "Desfazer", aoTocar: desfazer }, "ok");

    expect(recebidos).toHaveLength(1);
    const [aviso] = recebidos;
    expect(aviso.tipo).toBe("ok");
    expect(aviso.mensagem).toBe("Lançado: Padaria · R$ 45,90.");
    expect(aviso.acao?.rotulo).toBe("Desfazer");
    aviso.acao?.aoTocar();
    expect(desfazer).toHaveBeenCalledTimes(1);
  });

  it("aviso de erro não ganha ✓", () => {
    avisar("Não foi possível excluir.");
    expect(recebidos[0].tipo).toBeUndefined();
    expect(recebidos[0].acao).toBeUndefined();
  });
});
