"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import {
  ehSecao,
  normalizar,
  precoValido,
  separarItens,
  sugerirSecao,
  totalSeTodosComPreco,
  ultimaCompra,
  ultimoPreco,
} from "@/lib/compras";
import type { ItemCompra } from "@/lib/supabase/types";
import { msgErro } from "@/lib/erros";
import { ehUuid, opcional, texto } from "@/lib/form";
import type { createClient } from "@/lib/supabase/server";

const revalidar = () => {
  revalidatePath("/compras");
  revalidatePath("/dashboard");
};

const emCentavos = (n: number) => Math.round(n * 100) / 100;

// Campo "preco" do formulário: vazio = sem preço; aceita vírgula ("6,90"). "invalido" barra a ação.
function lerPreco(formData: FormData): number | null | "invalido" {
  const bruto = texto(formData, "preco").replace(",", ".");
  if (bruto === "") return null;
  const n = emCentavos(Number(bruto));
  return precoValido(n) ? n : "invalido";
}

export async function criarLista(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const nome = texto(formData, "nome");
    if (!nome || nome.length > 60) return falha("O nome da lista deve ter de 1 a 60 caracteres.");

    const { error } = await supabase
      .from("listas_compras")
      .insert({ household_id: ctx.householdId, nome, created_by: ctx.userId });
    if (error) {
      return falha(error.code === "23505" ? "Já existe uma lista com esse nome." : msgErro(error, "Não foi possível criar a lista."));
    }
    revalidar();
    return OK;
  });
}

// Os itens vão junto (on delete cascade).
export async function excluirLista(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Lista inválida.");
    const { error } = await supabase
      .from("listas_compras")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir a lista."));
    revalidar();
    return OK;
  });
}

// Um ou vários itens de uma vez ("leite, pão, ovos" ou uma lista colada: separarItens), num insert só.
// Quantidade, preço e seção do formulário valem só para um item. `secao` ausente ou fora da lista: o nome decide
// (sugerirSecao). Sem preço informado, entra o último preço conhecido de cada item (0013).
export async function adicionarItem(listaId: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const nomes = separarItens(texto(formData, "nome"));
    const quantidade = opcional(formData, "quantidade");
    const precoInformado = lerPreco(formData);
    const escolhida = formData.get("secao");
    if (nomes.length === 0 || nomes.some((n) => n.length > 80)) return falha("Cada item deve ter de 1 a 80 caracteres.");
    if (nomes.length > 100) return falha("Até 100 itens de uma vez.");
    if (quantidade && quantidade.length > 30) return falha("A quantidade pode ter até 30 caracteres.");
    if (precoInformado === "invalido") return falha("Preço inválido.");
    if (nomes.length > 1 && (quantidade || precoInformado !== null || ehSecao(escolhida))) {
      return falha("Quantidade, preço e seção valem para um item de cada vez.");
    }

    // O que já está na lista (a comprar ou no carrinho) não se repete: a pessoa vê o item e marca. Nem o que
    // aparece duas vezes no mesmo texto.
    const { data: naLista, error: erroLeitura } = await supabase
      .from("itens_compra")
      .select("nome")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", listaId)
      .is("arquivado_em", null)
      .returns<{ nome: string }[]>();
    if (erroLeitura) return falha(msgErro(erroLeitura, "Não foi possível adicionar o item."));
    const vistos = new Set((naLista ?? []).map((i) => normalizar(i.nome)));
    const novos = nomes.filter((nome) => {
      const chave = normalizar(nome);
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
    if (novos.length === 0) {
      return falha(nomes.length === 1 ? `"${nomes[0]}" já está na lista.` : "Esses itens já estão na lista.");
    }

    // Falha ao ler o histórico (ex.: antes da 0013) não impede de adicionar: o item entra sem preço.
    let historico: { nome: string; preco: number | null }[] = [];
    if (precoInformado === null) {
      const { data } = await supabase
        .from("itens_compra")
        .select("nome, preco")
        .eq("household_id", ctx.householdId)
        .not("preco", "is", null)
        .order("created_at", { ascending: false })
        .limit(400)
        .returns<{ nome: string; preco: number | null }[]>();
      historico = data ?? [];
    }

    const { error } = await supabase.from("itens_compra").insert(
      novos.map((nome) => {
        const preco = precoInformado ?? ultimoPreco(historico, nome);
        return {
          household_id: ctx.householdId,
          lista_id: listaId,
          nome,
          quantidade,
          secao: ehSecao(escolhida) ? escolhida : sugerirSecao(nome),
          created_by: ctx.userId,
          // Só quando há preço: sem ele o insert não depende da coluna (0013).
          ...(preco !== null ? { preco } : {}),
        };
      }),
    );
    if (error) return falha(msgErro(error, "Não foi possível adicionar o item."));
    revalidar();
    return OK;
  });
}

// Corrige nome, quantidade, seção (0014) e preço (0013; vazio apaga). Não deixa o novo nome repetir outro item
// da mesma lista.
export async function editarItem(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Item inválido.");
    const nome = texto(formData, "nome");
    const quantidade = opcional(formData, "quantidade");
    const secao = formData.get("secao");
    const preco = lerPreco(formData);
    if (!nome || nome.length > 80) return falha("O item deve ter de 1 a 80 caracteres.");
    if (quantidade && quantidade.length > 30) return falha("A quantidade pode ter até 30 caracteres.");
    if (!ehSecao(secao)) return falha("Seção inválida.");
    if (preco === "invalido") return falha("Preço inválido.");

    const { data: atual, error: erroItem } = await supabase
      .from("itens_compra")
      .select("lista_id")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .maybeSingle<{ lista_id: string }>();
    if (erroItem) return falha(msgErro(erroItem, "Não foi possível salvar o item."));
    if (!atual) return falha("Item não encontrado. Recarregue a página.");

    const { data: outros, error: erroOutros } = await supabase
      .from("itens_compra")
      .select("nome")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", atual.lista_id)
      .is("arquivado_em", null)
      .neq("id", id)
      .returns<{ nome: string }[]>();
    if (erroOutros) return falha(msgErro(erroOutros, "Não foi possível salvar o item."));
    if (outros?.some((i) => normalizar(i.nome) === normalizar(nome))) {
      return falha(`"${nome}" já está na lista.`);
    }

    const { data, error } = await supabase
      .from("itens_compra")
      .update({ nome, quantidade, secao, preco })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível salvar o item."));
    // Outra pessoa pode ter limpado ou excluído o item entre a leitura e o update.
    if (!data?.length) return falha("Item não encontrado. Recarregue a página.");
    revalidar();
    return OK;
  });
}

// Traz de volta os itens da última compra (os arquivados no mesmo instante), com quantidade, seção e último
// preço, menos o que já está na lista agora.
export async function repetirUltimaCompra(listaId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const [{ data: arquivados, error: erroArquivados }, { data: ativos, error: erroAtivos }] = await Promise.all([
      supabase
        .from("itens_compra")
        .select("*")
        .eq("household_id", ctx.householdId)
        .eq("lista_id", listaId)
        .not("arquivado_em", "is", null)
        .order("arquivado_em", { ascending: false })
        .limit(200)
        .returns<ItemCompra[]>(),
      supabase
        .from("itens_compra")
        .select("nome")
        .eq("household_id", ctx.householdId)
        .eq("lista_id", listaId)
        .is("arquivado_em", null)
        .returns<{ nome: string }[]>(),
    ]);
    if (erroArquivados || erroAtivos) return falha("Não foi possível repetir a compra.");

    const ultima = ultimaCompra(arquivados ?? []);
    if (ultima.length === 0) return falha("Ainda não há uma compra anterior nesta lista.");
    const presentes = new Set((ativos ?? []).map((i) => normalizar(i.nome)));
    const novos = ultima.filter((i) => !presentes.has(normalizar(i.nome)));
    if (novos.length === 0) return falha("Os itens da última compra já estão na lista.");

    const { error } = await supabase.from("itens_compra").insert(
      novos.map((i) => ({
        household_id: ctx.householdId,
        lista_id: listaId,
        nome: i.nome,
        quantidade: i.quantidade,
        secao: i.secao,
        created_by: ctx.userId,
        ...(i.preco != null ? { preco: i.preco } : {}),
      })),
    );
    if (error) return falha(msgErro(error, "Não foi possível repetir a compra."));
    revalidar();
    return OK;
  });
}

// Marca (no carrinho) ou desmarca (volta a comprar). Item arquivado não volta por aqui.
export async function alternarItem(id: string, comprado: boolean): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id) || typeof comprado !== "boolean") return falha("Item inválido.");
    const { data, error } = await supabase
      .from("itens_compra")
      .update({ comprado_em: comprado ? new Date().toISOString() : null })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .is("arquivado_em", null)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível atualizar o item."));
    if (!data?.length) return falha("Item não encontrado. Recarregue a página.");
    revalidar();
    return OK;
  });
}

export async function excluirItem(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Item inválido.");
    const { error } = await supabase
      .from("itens_compra")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir o item."));
    revalidar();
    return OK;
  });
}

// Tira da lista os itens já comprados, mas guarda (arquivado) para as sugestões de itens frequentes.
async function arquivarComprados(
  supabase: Awaited<ReturnType<typeof createClient>>,
  householdId: string,
  listaId: string,
) {
  // select("*"): devolve as linhas arquivadas (o total do fechar compra sai delas, atomicamente) e segue
  // funcionando antes da 0013, quando a coluna preco ainda não existe.
  return supabase
    .from("itens_compra")
    .update({ arquivado_em: new Date().toISOString() })
    .eq("household_id", householdId)
    .eq("lista_id", listaId)
    .not("comprado_em", "is", null)
    .is("arquivado_em", null)
    .select("*")
    .returns<{ preco?: number | null }[]>();
}

export async function limparComprados(listaId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const { error } = await arquivarComprados(supabase, ctx.householdId, listaId);
    if (error) return falha(msgErro(error, "Não foi possível limpar os itens comprados."));
    revalidar();
    return OK;
  });
}

// "Fechar compra": limpa os comprados e abre o lançamento do gasto já com o nome da lista e a categoria do
// mercado. O valor vem sugerido só se TODOS os itens do carrinho têm preço (um total parcial subestimaria o
// gasto); senão a pessoa informa. Se o lançamento for abandonado, a lista já foi limpa: a compra terminou, e
// o que foi comprado continua na memória das sugestões.
export async function fecharCompra(listaId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const { data: arquivados, error } = await arquivarComprados(supabase, ctx.householdId, listaId);
    if (error) return falha(msgErro(error, "Não foi possível fechar a compra."));
    // O total sai das linhas que foram de fato arquivadas; antes da 0013 não há preco e nada é sugerido.
    const total = totalSeTodosComPreco(arquivados ?? []);
    revalidar();
    redirect(`/lancamentos/novo?compra=${listaId}${total ? `&valor=${total.toFixed(2)}` : ""}`);
  });
}
