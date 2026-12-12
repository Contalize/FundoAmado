// Escrita de participantes (0039), usada pelas actions de lista. Não é "use server": não vira endpoint.
import type { createClient } from "@/lib/supabase/server";
import type { Participante } from "./listas";

type Cliente = Awaited<ReturnType<typeof createClient>>;

// Deixa a lista com exatamente estes participantes: tira quem saiu, muda o peso de quem ficou e inclui quem entrou.
// Casa pelo nome (único na lista). Repetir a chamada não muda nada.
export async function gravarParticipantes(
  supabase: Cliente,
  ctx: { householdId: string; userId: string },
  listaId: string,
  participantes: Participante[],
) {
  const { data: atuais, error } = await supabase
    .from("lista_participantes")
    .select("id, nome, partes")
    .eq("household_id", ctx.householdId)
    .eq("lista_id", listaId)
    .returns<{ id: string; nome: string; partes: number }[]>();
  if (error) return error;
  const chave = (n: string) => n.toLocaleLowerCase("pt-BR");
  const queridos = new Map(participantes.map((p) => [chave(p.nome), p]));
  const saem = (atuais ?? []).filter((a) => !queridos.has(chave(a.nome))).map((a) => a.id);
  if (saem.length) {
    const r = await supabase.from("lista_participantes").delete().in("id", saem).eq("household_id", ctx.householdId);
    if (r.error) return r.error;
  }
  for (const a of atuais ?? []) {
    const q = queridos.get(chave(a.nome));
    if (q && q.partes !== a.partes) {
      const r = await supabase
        .from("lista_participantes")
        .update({ partes: q.partes })
        .eq("id", a.id)
        .eq("household_id", ctx.householdId);
      if (r.error) return r.error;
    }
  }
  const tem = new Set((atuais ?? []).map((a) => chave(a.nome)));
  const entram = participantes.filter((p) => !tem.has(chave(p.nome)));
  if (!entram.length) return null;
  const r = await supabase.from("lista_participantes").insert(
    entram.map((p) => ({
      household_id: ctx.householdId,
      lista_id: listaId,
      membro_id: p.membro_id,
      nome: p.nome,
      partes: p.partes,
      created_by: ctx.userId,
    })),
  );
  return r.error;
}
