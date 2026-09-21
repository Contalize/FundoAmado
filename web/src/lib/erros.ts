// P0001 = `raise exception` das RPCs e triggers: a mensagem já vem em português, pronta pro
// usuário. Qualquer outro erro (constraint, RLS, rede, bug) vira a mensagem genérica, pra não
// mostrar nome de tabela ou de constraint na tela.
export function msgErro(error: { code: string; message: string }, generica: string): string {
  return error.code === "P0001" ? error.message : generica;
}
