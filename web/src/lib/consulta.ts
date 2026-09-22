import type { PostgrestError } from "@supabase/supabase-js";

// Leitura de página: uma falha do banco (tabela/coluna ainda não existe, RLS, rede) não pode
// virar "R$ 0,00" ou "nenhum item" como se fosse dado real. unwrap() quebra a página — o
// error.tsx da rota cuida da mensagem — em vez de mentir pro usuário.
export function unwrap<T>(resultado: { data: T | null; error: PostgrestError | null }): T {
  if (resultado.error) throw new Error(resultado.error.message);
  return resultado.data as T;
}
