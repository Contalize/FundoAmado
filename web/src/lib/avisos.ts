// Aviso curto na tela, no lugar do alert() do navegador (que trava a página e fica feio no app instalado no
// iPhone). Qualquer componente de cliente chama avisar(); o <Avisos /> do layout do app o mostra.
export const EVENTO_AVISO = "fundo:aviso";

export function avisar(mensagem: string) {
  window.dispatchEvent(new CustomEvent<string>(EVENTO_AVISO, { detail: mensagem }));
}
