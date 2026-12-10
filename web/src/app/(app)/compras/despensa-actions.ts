"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { interpretarItemCompra, multiplicadorQuantidade } from "@/lib/compras";
import { msgErro } from "@/lib/erros";
import { ehUuid, numero, opcional, texto } from "@/lib/form";
import { adicionarItemNatural } from "./actions";

const revalidar = () => {
  revalidatePath("/compras");
  revalidatePath("/dashboard");
};

// Aceita tanto campos separados quanto linha única em linguagem natural ("2 kg Arroz", "3 Leite").
export async function adicionarItemDespensa(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const bruto = texto(formData, "name");
    if (!bruto || bruto.length > 80) return falha("O nome deve ter de 1 a 80 caracteres.");

    const interpretado = interpretarItemCompra(bruto);
    const name = interpretado.nome;
    const qtdExtraida = interpretado.quantidade ? multiplicadorQuantidade(interpretado.quantidade) : null;
    const unidExtraida = interpretado.quantidade?.replace(/^[\d.,]+\s*/, "").trim() || null;

    const quantity = formData.has("quantity") ? Math.max(0, numero(formData, "quantity")) : (qtdExtraida ?? 1);
    const minQuantity = formData.has("min_quantity") ? Math.max(0, numero(formData, "min_quantity")) : 1;
    const unit = (opcional(formData, "unit") ?? unidExtraida ?? "un").slice(0, 20);

    const { error } = await supabase.from("pantry_items").insert({
      household_id: ctx.householdId,
      name,
      quantity,
      min_quantity: minQuantity,
      unit,
      created_by: ctx.userId,
    });
    if (error) return falha(msgErro(error, "Não foi possível adicionar à despensa."));
    revalidar();
    return OK;
  });
}

// 1 toque "Repor": põe o item na lista ativa com a quantidade padrão. O estoque não muda (zerar deixava a despensa
// em alerta permanente, já que nada a corrige depois).
export async function reporDaDespensaParaLista(
  listaId: string,
  nome: string,
  quantidadePadrao: string,
): Promise<ActionResult & { itemCompraIds?: string[] }> {
  return comContexto(async () => {
    if (!ehUuid(listaId) || typeof nome !== "string" || typeof quantidadePadrao !== "string") {
      return falha("Item inválido.");
    }
    const r = await adicionarItemNatural(listaId, quantidadePadrao ? `${quantidadePadrao} ${nome}` : nome);
    revalidar();
    return { error: r.error, itemCompraIds: r.ids };
  });
}

export async function excluirItemDespensa(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Item inválido.");
    const { error } = await supabase
      .from("pantry_items")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível remover da despensa."));
    revalidar();
    return OK;
  });
}

// Usado pelo FAB central de qualquer tela: adiciona na primeira lista da família (ou cria "Mercado" se não houver).
export async function adicionarRapidoNaPrimeiraLista(
  formData: FormData,
): Promise<ActionResult & { ids?: string[]; nomes?: string[] }> {
  return comContexto(async (ctx, supabase) => {

    const { data: listas, error: erroBusca } = await supabase
      .from("listas_compras")
      .select("id")
      .eq("household_id", ctx.householdId)
      .is("compartilhada_com", null) // o atalho é sempre da família: uma lista só de algumas pessoas não recebe item escondido
      .order("created_at")
      .limit(1)
      .returns<{ id: string }[]>();
    if (erroBusca) return falha(msgErro(erroBusca, "Não foi possível acessar a lista de compras."));

    let listaId = listas?.[0]?.id;
    if (!listaId) {
      const { data: criada, error: erroCriar } = await supabase
        .from("listas_compras")
        .insert({ household_id: ctx.householdId, nome: "Mercado", created_by: ctx.userId })
        .select("id")
        .single<{ id: string }>();
      if (erroCriar || !criada) return falha("Não foi possível criar a lista de compras.");
      listaId = criada.id;
    }

    return adicionarItemNatural(listaId, texto(formData, "nome"), texto(formData, "ean") || undefined);
  });
}
