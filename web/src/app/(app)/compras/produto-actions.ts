"use server";

import { MSG_SEM_SESSAO } from "@/lib/actions";
import { tipoDePreco } from "@/lib/compras";
import { listasDaFamilia } from "@/lib/consulta";
import { getHouseholdContext } from "@/lib/household";
import { createClient } from "@/lib/supabase/server";
import {
  adaptarOpenFoodFacts,
  comprasParecidas,
  normalizarEan,
  tamanhoDe,
  ultimaDoItem,
  type CompraDoItem,
  type CompraParecida,
  type PrecoPago,
  type Produto,
  type UltimaDoItem,
} from "@/lib/produtos";

export type BuscaProdutoResultado =
  | { encontrado: true; produto: Produto; historico: PrecoPago[] }
  | { encontrado: false; ean: string; historico: PrecoPago[] }
  | { erro: string };

// Código que a família ainda não conhece: o Open Food Facts sugere o nome. Vai só o número do código, daqui do
// servidor (o IP da pessoa não chega lá). Fora do ar, lento ou sem o produto: null, e a pessoa dá o nome.
async function sugerirPeloOpenFoodFacts(ean: string): Promise<Produto | null> {
  try {
    const campos = "product_name,product_name_pt,generic_name,generic_name_pt,brands,quantity";
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${ean}.json?fields=${campos}`, {
      // Eles pedem um User-Agent que identifique o app (documentação da API).
      headers: { "User-Agent": "FundoAmado/1.0 (https://fundoamado.vercel.app)", Accept: "application/json" },
      signal: AbortSignal.timeout(4000),
      // O mesmo código de barras volta muitas vezes (cada bipe, cada pessoa): um dia de cache no servidor (SEG-08).
      next: { revalidate: 86400 },
    });
    return res.ok ? adaptarOpenFoodFacts(ean, await res.json()) : null;
  } catch {
    return null;
  }
}

// Primeiro o que a família já tem: o catálogo e, sem ele, o último item bipado com esse código. Junto vêm os
// últimos preços pagos (os itens já comprados), o histórico do produto.
export async function buscarProduto(codigo: string): Promise<BuscaProdutoResultado> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { erro: MSG_SEM_SESSAO };
  const ean = normalizarEan(codigo);
  if (!ean) return { erro: "Código de barras inválido." };

  const supabase = await createClient();
  const listasFamilia = await listasDaFamilia(supabase, ctx.householdId);
  const consultar = (comTamanho: boolean) => {
    const pack = comTamanho ? ", pack_size, pack_unit, pack_count" : "";
    return Promise.all([
      supabase
        .from("products_catalog")
        .select(`name, brand, category, image_url, unit, last_paid_price${pack}`)
        .eq("household_id", ctx.householdId)
        .eq("barcode_ean", ean)
        .maybeSingle<{
          name: string;
          brand: string | null;
          category: string | null;
          image_url: string | null;
          unit: string | null;
          last_paid_price: number | null;
          pack_size?: number | string | null;
          pack_unit?: string | null;
          pack_count?: number | null;
        }>(),
      supabase
        .from("itens_compra")
        .select(`nome, preco, comprado_em, quantidade${pack}`)
        .eq("household_id", ctx.householdId)
        .in("lista_id", listasFamilia)
        .eq("ean", ean)
        .order("created_at", { ascending: false })
        .limit(20)
        .returns<
          {
            nome: string;
            preco: number | null;
            comprado_em: string | null;
            quantidade?: string | null;
            pack_size?: number | string | null;
            pack_unit?: string | null;
            pack_count?: number | null;
          }[]
        >(),
    ]);
  };
  let [catalogo, itens] = await consultar(true);
  // Antes da 0033 a coluna do tamanho não existe e a consulta inteira falha: repete sem ela (comportamento da Fase 1).
  if (catalogo.error?.code === "42703" || itens.error?.code === "42703") [catalogo, itens] = await consultar(false);
  // Antes da 0023 as duas consultas falham (tabela e coluna não existem): vale como "não conhece".
  const linhas = itens.data ?? [];
  const historico: PrecoPago[] = linhas
    .filter((i) => i.preco != null && i.comprado_em)
    .slice(0, 5)
    .map((i) => {
      const tipo = tipoDePreco(i.quantidade);
      return {
        preco: Number(i.preco),
        data: i.comprado_em!.slice(0, 10),
        embalagem: tamanhoDe(i.pack_size, i.pack_unit, i.pack_count),
        ...(tipo !== "pacote" ? { tipo } : {}),
      };
    });
  const c = catalogo.data;
  const nome = c?.name ?? linhas[0]?.nome;
  if (!nome) {
    // Leitura que falhou não é "código desconhecido": sem saber, o código não sai do app.
    if (catalogo.error || itens.error) return { encontrado: false, ean, historico };
    const sugerido = await sugerirPeloOpenFoodFacts(ean);
    return sugerido ? { encontrado: true, produto: sugerido, historico } : { encontrado: false, ean, historico };
  }
  return {
    encontrado: true,
    historico,
    produto: {
      ean,
      nome,
      marca: c?.brand ?? null,
      categoria: c?.category ?? null,
      imagemUrl: c?.image_url ?? null,
      unidade: c?.unit ?? null,
      embalagem: tamanhoDe(c?.pack_size, c?.pack_unit, c?.pack_count),
      ultimoPreco: historico.find((h) => !h.tipo)?.preco ?? (c?.last_paid_price != null ? Number(c.last_paid_price) : null),
    },
  };
}

// "Comparar com…": compras anteriores, em outras embalagens e outros códigos, do que parece ser o mesmo produto (as duas
// primeiras palavras do nome). Nada é gravado: a pessoa vê o custo de cada uma e decide. Só entram compras com tamanho;
// antes da 0033 a consulta falha e a lista vem vazia.
export async function buscarComprasParecidas(
  nome: string,
  codigo: string,
): Promise<{ compras: CompraParecida[] } | { erro: string }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { erro: MSG_SEM_SESSAO };
  const ean = typeof codigo === "string" ? normalizarEan(codigo) : null;
  if (!ean) return { erro: "Código de barras inválido." };
  if (typeof nome !== "string" || !nome.trim() || nome.length > 80) return { compras: [] };

  const supabase = await createClient();
  const listasFamilia = await listasDaFamilia(supabase, ctx.householdId);
  const { data, error } = await supabase
    .from("itens_compra")
    .select("nome, ean, preco, comprado_em, pack_size, pack_unit, pack_count")
    .eq("household_id", ctx.householdId)
    .in("lista_id", listasFamilia)
    .not("pack_size", "is", null)
    .not("preco", "is", null)
    .not("comprado_em", "is", null)
    .order("created_at", { ascending: false })
    .limit(200)
    .returns<
      {
        nome: string;
        ean: string | null;
        preco: number;
        comprado_em: string;
        pack_size: number | string;
        pack_unit: string;
        pack_count: number | null;
      }[]
    >();
  if (error) return { compras: [] };
  const candidatas: CompraParecida[] = [];
  for (const i of data ?? []) {
    const embalagem = tamanhoDe(i.pack_size, i.pack_unit, i.pack_count);
    if (embalagem) {
      candidatas.push({ nome: i.nome, ean: i.ean, preco: Number(i.preco), data: i.comprado_em.slice(0, 10), embalagem });
    }
  }
  return { compras: comprasParecidas(nome, ean, candidatas) };
}

// "Mesmo item, qualquer marca": a última compra do item ("Leite") pelo nome, sem olhar o código. Só leitura; a marca vem
// do catálogo do código daquela compra. Se a leitura falha, é erro (nunca "nunca comprou").
export async function buscarUltimaDoItem(nome: string): Promise<{ ultima: UltimaDoItem | null } | { erro: string }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { erro: MSG_SEM_SESSAO };
  if (typeof nome !== "string" || !nome.trim() || nome.length > 80) return { ultima: null };

  const supabase = await createClient();
  const listasFamilia = await listasDaFamilia(supabase, ctx.householdId);
  const { data, error } = await supabase
    .from("itens_compra")
    .select("nome, ean, preco, comprado_em, quantidade, pack_size, pack_unit, pack_count")
    .eq("household_id", ctx.householdId)
    .in("lista_id", listasFamilia)
    .not("preco", "is", null)
    .not("comprado_em", "is", null)
    .order("created_at", { ascending: false })
    .limit(400)
    .returns<CompraDoItem[]>();
  if (error) return { erro: "Não foi possível ler o histórico do item." };
  const ultima = ultimaDoItem(data ?? [], nome);
  if (!ultima || !ultima.ean) return { ultima };
  const { data: produto } = await supabase
    .from("products_catalog")
    .select("brand")
    .eq("household_id", ctx.householdId)
    .eq("barcode_ean", ultima.ean)
    .maybeSingle<{ brand: string | null }>();
  return { ultima: { ...ultima, marca: produto?.brand ?? null } };
}
