// Busca de produto por EAN em cascata: catalogo da familia (products_catalog) -> Open Food Facts -> (adapter Cosmos).
// Logica pura: quem chama injeta as fontes, entao nao ha rede nem banco aqui (testavel).

export type FonteProduto = "catalogo" | "cache_global" | "openfoodfacts" | "cosmos";

export interface Produto {
  ean: string;
  nome: string;
  marca: string | null;
  categoria: string | null;
  imagemUrl: string | null;
  unidade: string | null;
  ultimoPreco?: number | null;
}

export type ResultadoProduto =
  | { encontrado: true; fonte: FonteProduto; produto: Produto }
  | { encontrado: false; ean: string };

// Uma fonte devolve o produto, null (nao achou) ou lanca (fora do ar): a cascata trata lancar como "nao achou".
export type FonteDeProduto = (ean: string) => Promise<Produto | null>;

export const normalizarEan = (bruto: string): string | null => {
  const ean = bruto.replace(/\D/g, "");
  return /^\d{8,14}$/.test(ean) ? ean : null;
};

export async function buscarProdutoEmCascata(
  bruto: string,
  fontes: { fonte: FonteProduto; buscar: FonteDeProduto }[],
): Promise<ResultadoProduto> {
  const ean = normalizarEan(bruto);
  if (!ean) return { encontrado: false, ean: bruto };
  for (const { fonte, buscar } of fontes) {
    try {
      const produto = await buscar(ean);
      if (produto) return { encontrado: true, fonte, produto };
    } catch {
      // fonte fora do ar: tenta a proxima
    }
  }
  return { encontrado: false, ean };
}

const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

// Open Food Facts: GET /api/v2/product/{ean}.json. Imagem so com https (a coluna do banco exige).
export function adaptarOpenFoodFacts(ean: string, json: unknown): Produto | null {
  const raiz = json as { status?: number; product?: Record<string, unknown> } | null;
  if (!raiz || raiz.status !== 1 || !raiz.product) return null;
  const p = raiz.product;
  const nome = texto(p.product_name_pt) ?? texto(p.product_name) ?? texto(p.generic_name_pt) ?? texto(p.generic_name);
  if (!nome) return null;
  const imagem = texto(p.image_front_small_url) ?? texto(p.image_url);
  const categoria = texto(p.categories)?.split(",")[0]?.trim() ?? null;
  return {
    ean,
    nome: nome.slice(0, 120),
    marca: texto(p.brands)?.split(",")[0]?.trim().slice(0, 80) ?? null,
    categoria: categoria?.slice(0, 80) ?? null,
    imagemUrl: imagem?.startsWith("https://") ? imagem : null,
    unidade: texto(p.quantity)?.slice(0, 20) ?? null,
  };
}

export const buscarNoOpenFoodFacts: FonteDeProduto = async (ean) => {
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${ean}.json`, {
    headers: { "User-Agent": "FundoAmado/1.0 (app de financas do casal)", Accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  return res.ok ? adaptarOpenFoodFacts(ean, await res.json()) : null;
};

// Adapter pronto para a Cosmos Bluesoft (token em COSMOS_API_TOKEN, so no servidor). Sem token, nao participa.
export const buscarNaCosmos: FonteDeProduto = async (ean) => {
  const token = process.env.COSMOS_API_TOKEN;
  if (!token) return null;
  const res = await fetch(`https://api.cosmos.bluesoft.com.br/gtins/${ean}.json`, {
    headers: { "X-Cosmos-Token": token, "User-Agent": "FundoAmado/1.0", Accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return null;
  const j = (await res.json()) as Record<string, unknown>;
  const nome = texto(j.description);
  if (!nome) return null;
  const marca = (j.brand as { name?: unknown } | null)?.name;
  const categoria = (j.gpc as { description?: unknown } | null)?.description;
  const thumb = texto(j.thumbnail);
  return {
    ean,
    nome: nome.slice(0, 120),
    marca: texto(marca)?.slice(0, 80) ?? null,
    categoria: texto(categoria)?.slice(0, 80) ?? null,
    imagemUrl: thumb?.startsWith("https://") ? thumb : null,
    unidade: null,
  };
};
