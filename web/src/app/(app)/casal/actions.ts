"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { msgErro } from "@/lib/erros";
import { ehUuid, opcional, texto } from "@/lib/form";
import { dataNaFaixa } from "@/lib/lancamentos";
import { hojeSP } from "@/lib/periodo";

const revalidar = () => revalidatePath("/casal");

export async function criarEventoCasal(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const title = texto(formData, "title");
    const startsOn = texto(formData, "starts_on");
    const kind = texto(formData, "kind") === "marco" ? "marco" : "agenda";
    const notes = opcional(formData, "notes");

    if (!title || title.length > 100) return falha("Informe o título (até 100 caracteres).");
    if (!dataNaFaixa(startsOn, "1900-01-01")) return falha("Data inválida.");
    if (notes && notes.length > 500) return falha("Observação longa demais.");

    const { error } = await supabase.from("couple_events").insert({
      household_id: ctx.householdId,
      title,
      starts_on: startsOn,
      kind,
      notes,
      created_by: ctx.userId,
    });
    if (error) return falha(msgErro(error, "Não foi possível salvar o evento."));
    revalidar();
    return OK;
  });
}

export async function excluirEventoCasal(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Evento inválido.");
    const { error } = await supabase
      .from("couple_events")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir o evento."));
    revalidar();
    return OK;
  });
}

const TIPOS_IDEIA = ["lugar", "restaurante", "viagem"] as const;

export async function criarIdeiaCasal(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const title = texto(formData, "title");
    const kind = texto(formData, "kind") || "restaurante";
    const url = opcional(formData, "url");

    if (!title || title.length > 100) return falha("Informe o nome (até 100 caracteres).");
    if (!(TIPOS_IDEIA as readonly string[]).includes(kind)) return falha("Categoria inválida.");
    if (url && (!/^https?:\/\//.test(url) || url.length > 500)) return falha("Link inválido (use https://...).");

    const { error } = await supabase.from("date_ideas").insert({
      household_id: ctx.householdId,
      title,
      kind,
      url,
      created_by: ctx.userId,
    });
    if (error) return falha(msgErro(error, "Não foi possível salvar a ideia."));
    revalidar();
    return OK;
  });
}

export async function alternarIdeiaRealizada(id: string, feita: boolean): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Ideia inválida.");
    const hoje = hojeSP();
    const { error } = await supabase
      .from("date_ideas")
      .update({ done_on: feita ? hoje : null })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível atualizar a ideia."));
    revalidar();
    return OK;
  });
}

export async function excluirIdeiaCasal(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Ideia inválida.");
    const { error } = await supabase
      .from("date_ideas")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir a ideia."));
    revalidar();
    return OK;
  });
}
