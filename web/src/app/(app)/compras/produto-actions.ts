"use server";

import { getHouseholdContext } from "@/lib/household";
import { createClient } from "@/lib/supabase/server";
import { normalizarEan, type PrecoPago, type Produto } from "@/lib/produtos";

export type BuscaProdutoResultado =
  | { encontrado: true; produto: Produto; historico: PrecoPago[] }
  | { encontrado: false; ean: string; historico: PrecoPago[] }
  | { erro: string };

// Só no que a família já tem (decisão de 13/11/2026: nenhum código de barras sai do app): o catálogo e, sem ele, o
// último item bipado com esse código. Junto vêm os últimos preços pagos (os itens já comprados), o histórico do produto.
export async function buscarProduto(codigo: string): Promise<BuscaProdutoResultado> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { erro: "Sessão inválida." };
  const ean = normalizarEan(codigo);
  if (!ean) return { erro: "Código de barras inválido." };

  const supabase = await createClient();
  const [catalogo, itens] = await Promise.all([
    supabase
      .from("products_catalog")
      .select("name, brand, category, image_url, unit, last_paid_price")
      .eq("household_id", ctx.householdId)
      .eq("barcode_ean", ean)
      .maybeSingle<{
        name: string;
        brand: string | null;
        category: string | null;
        image_url: string | null;
        unit: string | null;
        last_paid_price: number | null;
      }>(),
    supabase
      .from("itens_compra")
      .select("nome, preco, comprado_em")
      .eq("household_id", ctx.householdId)
      .eq("ean", ean)
      .order("created_at", { ascending: false })
      .limit(20)
      .returns<{ nome: string; preco: number | null; comprado_em: string | null }[]>(),
  ]);
  // Antes da 0023 as duas consultas falham (tabela e coluna não existem): vale como "não conhece".
  const linhas = itens.data ?? [];
  const historico = linhas
    .filter((i) => i.preco != null && i.comprado_em)
    .slice(0, 5)
    .map((i) => ({ preco: Number(i.preco), data: i.comprado_em!.slice(0, 10) }));
  const c = catalogo.data;
  const nome = c?.name ?? linhas[0]?.nome;
  if (!nome) return { encontrado: false, ean, historico };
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
      ultimoPreco: historico[0]?.preco ?? (c?.last_paid_price != null ? Number(c.last_paid_price) : null),
    },
  };
}
