"use server";

import { getHouseholdContext } from "@/lib/household";
import { createClient } from "@/lib/supabase/server";
import {
  buscarNaCosmos,
  buscarNoOpenFoodFacts,
  buscarProdutoEmCascata,
  normalizarEan,
  type Produto,
  type ResultadoProduto,
} from "@/lib/produtos";

export type BuscaProdutoResultado = ResultadoProduto | { erro: string };

// Dupla camada: 1) catalogo da familia (products_catalog: preco, categoria customizada, historico sob RLS),
// 2) cache global imutavel (products_global_cache: metadados brutos ON CONFLICT DO NOTHING),
// 3) Open Food Facts, 4) Cosmos Bluesoft.
export async function buscarProduto(codigo: string): Promise<BuscaProdutoResultado> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { erro: "Sessão inválida." };
  if (!normalizarEan(codigo)) return { erro: "Código de barras inválido." };

  const supabase = await createClient();
  const doCatalogo = async (ean: string): Promise<Produto | null> => {
    const { data } = await supabase
      .from("products_catalog")
      .select("barcode_ean, name, brand, category, image_url, unit, last_paid_price")
      .eq("household_id", ctx.householdId)
      .eq("barcode_ean", ean)
      .maybeSingle();
    return data
      ? {
          ean,
          nome: data.name,
          marca: data.brand,
          categoria: data.category,
          imagemUrl: data.image_url,
          unidade: data.unit,
          ultimoPreco: data.last_paid_price != null ? Number(data.last_paid_price) : null,
        }
      : null;
  };

  const doCacheGlobal = async (ean: string): Promise<Produto | null> => {
    const { data } = await supabase
      .from("products_global_cache")
      .select("barcode_ean, name, brand, image_url")
      .eq("barcode_ean", ean)
      .maybeSingle();
    return data
      ? { ean, nome: data.name, marca: data.brand, categoria: null, imagemUrl: data.image_url, unidade: null }
      : null;
  };

  const r = await buscarProdutoEmCascata(codigo, [
    { fonte: "catalogo", buscar: doCatalogo },
    { fonte: "cache_global", buscar: doCacheGlobal },
    { fonte: "openfoodfacts", buscar: buscarNoOpenFoodFacts },
    { fonte: "cosmos", buscar: buscarNaCosmos },
  ]);

  if (r.encontrado && r.fonte !== "catalogo") {
    const p = r.produto;
    if (r.fonte === "openfoodfacts" || r.fonte === "cosmos") {
      await supabase.from("products_global_cache").upsert(
        {
          barcode_ean: p.ean,
          name: p.nome,
          brand: p.marca,
          image_url: p.imagemUrl,
        },
        { onConflict: "barcode_ean", ignoreDuplicates: true },
      );
    }
    await supabase.from("products_catalog").upsert(
      {
        household_id: ctx.householdId,
        barcode_ean: p.ean,
        name: p.nome,
        brand: p.marca,
        category: p.categoria,
        image_url: p.imagemUrl,
        unit: p.unidade,
        source: r.fonte === "cache_global" ? "openfoodfacts" : r.fonte,
        created_by: ctx.userId,
      },
      { onConflict: "household_id,barcode_ean", ignoreDuplicates: true },
    );
  }
  return r;
}
