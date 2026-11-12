// Aviso curto na tela, no lugar do alert() do navegador (que trava a página e fica feio no app instalado no
// iPhone). Qualquer componente de cliente chama avisar(); o <Avisos /> do layout do app o mostra.
export const EVENTO_AVISO = "fundo:aviso";

// `acao` põe um botão no aviso (ex.: "Desfazer"); tocar nele roda aoTocar e fecha o aviso.
export interface Aviso {
  mensagem: string;
  acao?: { rotulo: string; aoTocar: () => void };
}

export function avisar(mensagem: string, acao?: Aviso["acao"]) {
  window.dispatchEvent(new CustomEvent<Aviso>(EVENTO_AVISO, { detail: { mensagem, acao } }));
}
