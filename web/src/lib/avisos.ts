// Aviso curto na tela, no lugar do alert() do navegador (que trava a página e fica feio no app instalado no
// iPhone). Qualquer componente de cliente chama avisar(); o <Avisos /> do layout do app o mostra.
export const EVENTO_AVISO = "fundo:aviso";

// `acao` põe um botão no aviso (ex.: "Desfazer"); tocar nele roda aoTocar e fecha o aviso.
// `tipo: "ok"` marca a confirmação de algo que deu certo: o aviso mostra um ✓ (o texto continua dizendo o quê).
export interface Aviso {
  mensagem: string;
  acao?: { rotulo: string; aoTocar: () => void };
  tipo?: "ok";
}

export function avisar(mensagem: string, acao?: Aviso["acao"], tipo?: Aviso["tipo"]) {
  window.dispatchEvent(new CustomEvent<Aviso>(EVENTO_AVISO, { detail: { mensagem, acao, tipo } }));
}
