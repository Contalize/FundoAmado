export const SENHA_MIN = 8;

// Cadastro e redefinição pedem a mesma coisa: senha nova + confirmação.
export function validarSenha(senha: string, confirmacao: string): string | null {
  if (senha !== confirmacao) return "As senhas não coincidem.";
  if (senha.length < SENHA_MIN) return `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`;
  return null;
}
