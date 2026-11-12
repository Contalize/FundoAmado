import { unstable_rethrow } from "next/navigation";

// Não afirma que nada foi salvo: a ação pode ter chegado ao servidor sem a resposta voltar, e repetir duplicaria.
export const SEM_CONEXAO = "Sem conexão. Confira se foi salvo antes de tentar de novo.";

// Chama uma server action pelo cliente sem derrubar a página: se a rede cair, a promessa rejeita e, dentro de
// startTransition, isso sobe ao error boundary e apaga o formulário. Aqui vira { error }. O redirect() da action
// também chega como rejeição de propósito, e unstable_rethrow o devolve ao Next para a navegação acontecer.
export async function chamarAction<T extends { error: string | null }>(
  fn: () => Promise<T>,
): Promise<T | { error: string }> {
  try {
    return await fn();
  } catch (e) {
    unstable_rethrow(e);
    // Qualquer outra falha (rede, mas também erro do servidor ou deploy novo) vira a mesma mensagem: fica o rastro no console.
    console.error(e);
    return { error: SEM_CONEXAO };
  }
}
