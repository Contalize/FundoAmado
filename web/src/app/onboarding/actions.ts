"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { msgErro } from "@/lib/erros";
import { salvarNomeExibicao } from "@/lib/perfil";
import { texto } from "@/lib/form";
import { getHouseholdContext } from "@/lib/household";
import { falha, type ActionResult } from "@/lib/actions";
import { registrarAceite } from "@/lib/termos";
import { CATEGORIAS_SUGERIDAS } from "@/lib/cadastros";

export async function criarFamilia(
  _prevState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const displayName = texto(formData, "displayName");
  // "Só eu": o espaço leva o nome da pessoa e ninguém precisa inventar um nome de família. Convidar alguém depois não
  // muda nada no banco: o espaço de uma pessoa só é o mesmo espaço, com um membro.
  const familyName = formData.get("solo") === "1" ? displayName : texto(formData, "familyName");
  if (!displayName) return falha("Informe seu nome.");
  if (!familyName) return falha("Dê um nome ao espaço de vocês.");
  if (familyName.length > 80) return falha("O nome da família pode ter até 80 caracteres.");
  // Uma pessoa pertence a uma só família (o banco também garante, desde a 0016).
  if (await getHouseholdContext()) return falha("Você já pertence a uma família.");

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return falha("Não autenticado.");
  // Quem aceitou os termos no cadastro ainda não tinha sessão: a prova do aceite é gravada aqui, no 1º acesso.
  const aceiteErro = await registrarAceite(supabase);
  if (aceiteErro) return falha(aceiteErro);

  const nomeErro = await salvarNomeExibicao(supabase, data.claims.sub, displayName);
  if (nomeErro) return falha(nomeErro);

  const { data: householdId, error } = await supabase.rpc("create_household", { household_name: familyName });
  if (error) return falha(msgErro(error, "Não foi possível criar a família."));
  // As sugeridas (Pedágio, Manutenção do carro, Seguro/IPVA) entram junto com o cadastro padrão da 0001. Falhar aqui
  // não impede a família: o botão "Adicionar sugeridas" da tela de categorias faz o mesmo depois.
  if (typeof householdId === "string") {
    await supabase.from("categorias").insert(CATEGORIAS_SUGERIDAS.map((c) => ({ household_id: householdId, ...c })));
  }

  redirect("/dashboard");
}

export async function entrarComConvite(
  _prevState: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const displayName = texto(formData, "displayName");
  const code = texto(formData, "code").toUpperCase();
  if (!displayName) return falha("Informe seu nome.");
  if (!code) return falha("Informe o código do convite.");
  // O convite é conferido antes de gravar o aceite e o nome: o código tem 12 caracteres hexadecimais (create_invite,
  // 0006) e quem já tem família não entra em outra. Vencido ou já usado, só a RPC sabe (e ela grava tudo de uma vez).
  if (!/^[0-9A-F]{12}$/.test(code)) return falha("Convite inválido ou expirado.");
  if (await getHouseholdContext()) return falha("Você já pertence a uma família.");

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return falha("Não autenticado.");
  // Quem aceitou os termos no cadastro ainda não tinha sessão: a prova do aceite é gravada aqui, no 1º acesso.
  const aceiteErro = await registrarAceite(supabase);
  if (aceiteErro) return falha(aceiteErro);

  const nomeErro = await salvarNomeExibicao(supabase, data.claims.sub, displayName);
  if (nomeErro) return falha(nomeErro);

  const { error } = await supabase.rpc("accept_invite", { invite_code: code });
  // A RPC já explica o motivo ("família já tem 2 pessoas", "já pertence a uma família"...).
  if (error) return falha(msgErro(error, "Convite inválido ou expirado."));

  redirect("/dashboard");
}
