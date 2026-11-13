import type { SupabaseClient } from "@supabase/supabase-js";
import { ausenteNoBanco } from "@/lib/consulta";

// Termos de Uso e Política de Privacidade (LGPD art. 6º, VI e art. 9º). O aceite vai para os metadados da conta
// (`termos_versao` + `termos_aceitos_em`), que viajam no token: o proxy confere sem consultar o banco. A prova fica no
// banco (registrarAceite, abaixo). Mudou o texto de forma relevante → nova versão: quem aceitou a anterior é levado a
// /aceitar-termos na próxima página que abrir.
export const TERMOS_VERSAO = "2026-11-13";
export const TERMOS_DATA = "13 de novembro de 2026";
export const ACEITE_PATH = "/aceitar-termos";

// Quem responde pelos dados (controlador) e o canal para pedidos do titular. Controlador decidido pelo dono em
// 04/11/2026; o e-mail ainda é decisão dele (VISAO_PRODUTO §6, "em aberto" 6) e a página mostra o marcador até lá.
// Revisar os textos com advogado antes de abrir ao público.
export const CONTROLADOR = "Afonso Franco, pessoa física, com domicílio em São Paulo/SP";
export const EMAIL_PRIVACIDADE = "[A DEFINIR: e-mail para assuntos de privacidade]";

export function aceitouTermosVigentes(metadados: unknown): boolean {
  return (
    typeof metadados === "object" &&
    metadados !== null &&
    (metadados as Record<string, unknown>).termos_versao === TERMOS_VERSAO
  );
}

// As duas caixas obrigatórias (cadastro e /aceitar-termos). Devolve a mensagem de erro, ou null se marcou as duas.
export function erroDoAceite(formData: FormData): string | null {
  if (formData.get("aceiteTermos") !== "on") return "Para continuar, aceite os Termos de Uso e a Política de Privacidade.";
  if (formData.get("maioridade") !== "on") return "O FundoAmado é para pessoas com 18 anos ou mais.";
  return null;
}

export function metadadosDoAceite(agora = new Date()) {
  return { termos_versao: TERMOS_VERSAO, termos_aceitos_em: agora.toISOString() };
}

// A PROVA do aceite (0019): os metadados acima a própria pessoa consegue reescrever pela API de login, então servem só
// de atalho para o proxy. A função do banco grava a hora dele e não deixa editar depois. Antes da 0019 a função não
// existe e fica valendo só o atalho, como antes.
export async function registrarAceite(supabase: SupabaseClient): Promise<string | null> {
  const { error } = await supabase.rpc("registrar_aceite", { p_versao: TERMOS_VERSAO });
  if (!error || ausenteNoBanco(error)) return null;
  return "Não foi possível registrar o aceite dos termos. Tente de novo.";
}
