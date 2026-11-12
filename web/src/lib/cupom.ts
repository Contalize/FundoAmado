// Parser e decodificador de Cupons Fiscais (NFC-e) e Códigos de Barras (EAN/GTIN) para a lista de mercado.
// Permite que o casal registre as compras sem atrito de digitação manual na saída do mercado ou em casa.

export interface ItemCupomNFCe {
  nome: string;
  quantidade: number;
  unidade?: string;
  precoUnitario: number;
  ean?: string;
}

export interface DadosNFCe {
  valido: boolean;
  chaveAcesso?: string;
  estado?: string;
  valorTotal?: number;
  dataEmissao?: string;
  urlConsulta?: string;
  fornecedor?: string;
  itens?: ItemCupomNFCe[];
}

// Estados mapeados pelo código IBGE inicial da chave de acesso de 44 dígitos
const ESTADOS_IBGE: Record<string, string> = {
  "11": "RO",
  "12": "AC",
  "13": "AM",
  "14": "RR",
  "15": "PA",
  "16": "AP",
  "17": "TO",
  "21": "MA",
  "22": "PI",
  "23": "CE",
  "24": "RN",
  "25": "PB",
  "26": "PE",
  "27": "AL",
  "28": "SE",
  "29": "BA",
  "31": "MG",
  "32": "ES",
  "33": "RJ",
  "35": "SP",
  "41": "PR",
  "42": "SC",
  "43": "RS",
  "50": "MS",
  "51": "MT",
  "52": "GO",
  "53": "DF",
};

/**
 * Decodifica o conteúdo lido de um QR Code de NFC-e ou chave colada.
 * Suporta o padrão nacional da NFC-e (Encat / SEFAZ) onde o parâmetro 'p'
 * traz os dados separados por pipe ('|').
 */
export function extrairDadosNFCe(conteudoOuUrl: string): DadosNFCe {
  if (!conteudoOuUrl || typeof conteudoOuUrl !== "string") {
    return { valido: false };
  }

  const texto = conteudoOuUrl.trim();

  // Caso 0: XML completo da NFC-e (<det>...<prod>...</prod></det> e <vNF>)
  if (texto.includes("<prod>") && texto.includes("<vNF>")) {
    const chaveXml = texto.match(/Id="NFe(\d{44})"/)?.[1] ?? texto.match(/<chNFe>(\d{44})<\/chNFe>/)?.[1];
    const valorXml = Number(texto.match(/<vNF>(\d+(?:\.\d{1,2})?)<\/vNF>/)?.[1] ?? 0);
    const emitenteXml = texto.match(/<emit>[\s\S]*?<xNome>([^<]+)<\/xNome>/)?.[1]?.trim();
    const itens: ItemCupomNFCe[] = [];
    for (const det of texto.matchAll(/<prod>([\s\S]*?)<\/prod>/g)) {
      const p = det[1];
      const nome = p.match(/<xProd>([^<]+)<\/xProd>/)?.[1]?.trim();
      const qtd = Number(p.match(/<qCom>([^<]+)<\/qCom>/)?.[1] ?? 1);
      const un = p.match(/<uCom>([^<]+)<\/uCom>/)?.[1]?.trim();
      const preco = Number(p.match(/<vUnCom>([^<]+)<\/vUnCom>/)?.[1] ?? 0);
      const eanRaw = p.match(/<cEAN>(\d{8,14})<\/cEAN>/)?.[1];
      if (nome && preco > 0) {
        itens.push({
          nome: nome.slice(0, 80),
          quantidade: Number.isFinite(qtd) && qtd > 0 ? qtd : 1,
          unidade: un?.slice(0, 20),
          precoUnitario: Math.round(preco * 100) / 100,
          ean: eanRaw,
        });
      }
    }
    const codIbge = chaveXml?.slice(0, 2) ?? "";
    return {
      valido: valorXml > 0 || itens.length > 0 || Boolean(chaveXml),
      chaveAcesso: chaveXml,
      estado: ESTADOS_IBGE[codIbge] ?? "BR",
      valorTotal: valorXml > 0 ? valorXml : undefined,
      fornecedor: emitenteXml?.slice(0, 80),
      itens: itens.length > 0 ? itens : undefined,
    };
  }

  // Caso 1: Chave de acesso direta com 44 dígitos numéricos
  const chaveApenasDigitos = texto.replace(/\D/g, "");
  if (chaveApenasDigitos.length === 44 && !texto.includes("http")) {
    const codIbge = chaveApenasDigitos.slice(0, 2);
    return {
      valido: true,
      chaveAcesso: chaveApenasDigitos,
      estado: ESTADOS_IBGE[codIbge] ?? "BR",
    };
  }

  // Caso 2: URL de QR Code da SEFAZ
  try {
    let url: URL;
    try {
      url = new URL(texto);
    } catch {
      return { valido: false };
    }

    const paramP = url.searchParams.get("p");
    if (!paramP) {
      // Algumas SEFAZ passam a chave no parâmetro 'chNFe' ou na rota
      const chNFe = url.searchParams.get("chNFe") || url.searchParams.get("chave");
      if (chNFe && chNFe.length === 44) {
        const codIbge = chNFe.slice(0, 2);
        return {
          valido: true,
          chaveAcesso: chNFe,
          estado: ESTADOS_IBGE[codIbge] ?? "BR",
          urlConsulta: texto,
        };
      }
      return { valido: false, urlConsulta: texto };
    }

    // O parâmetro 'p' da NFC-e pode conter campos separados por pipe '|'
    // Formato 1: chNFe|versao|tpAmb|cDest|dhEmi|vNF|vICMS|digVal|cIdToken|cHashQR
    // Formato 2: chNFe|2|tpAmb|cIdToken|cHashQR (versão simplificada)
    const partes = paramP.split("|");
    const possivelChave = partes[0]?.replace(/\D/g, "");

    let chaveAcesso: string | undefined;
    let estado: string | undefined;
    let valorTotal: number | undefined;

    if (possivelChave && possivelChave.length === 44) {
      chaveAcesso = possivelChave;
      const codIbge = chaveAcesso.slice(0, 2);
      estado = ESTADOS_IBGE[codIbge] ?? "BR";
    }

    // Tenta encontrar o valor nos campos (se houver vNF numérico com ponto/vírgula decimal)
    for (const parte of partes) {
      // Se for formato de valor monetário (ex.: "142.80" ou "59.90")
      if (/^\d+\.\d{2}$/.test(parte)) {
        const v = parseFloat(parte);
        if (!isNaN(v) && v > 0) {
          valorTotal = v;
          break;
        }
      }
    }

    return {
      valido: Boolean(chaveAcesso || valorTotal),
      chaveAcesso,
      estado,
      valorTotal,
      urlConsulta: texto,
    };
  } catch {
    return { valido: false };
  }
}

/**
 * Consulta informações de um produto por código de barras (EAN-13, EAN-8).
 * Primeiro checa a memória da família (se já existe mapeado), senão consulta a API pública Open Food Facts.
 */
export async function consultarCodigoBarras(
  codigo: string,
  historicoFamilia?: Map<string, string>,
): Promise<{ nome: string; encontrado: boolean; origem: "familia" | "openfoodfacts" | "desconhecido" }> {
  const ean = codigo.trim().replace(/\D/g, "");
  if (!ean || ean.length < 8 || ean.length > 14) {
    return { nome: "", encontrado: false, origem: "desconhecido" };
  }

  // 1. Memória da família tem prioridade absoluta
  if (historicoFamilia && historicoFamilia.has(ean)) {
    return {
      nome: historicoFamilia.get(ean)!,
      encontrado: true,
      origem: "familia",
    };
  }

  // 2. Consulta Open Food Facts Brasil (leitura sem autenticação, com User-Agent obrigatório)
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${ean}.json`, {
      headers: {
        "User-Agent": "FinancasCasalAfonsoMariana - WebApp/1.0 (contato@antigravity.dev)",
        Accept: "application/json",
      },
      next: { revalidate: 86400 }, // Cache de 24h
    });

    if (!res.ok) {
      return { nome: "", encontrado: false, origem: "desconhecido" };
    }

    const data = await res.json();
    if (data.status === 1 && data.product) {
      const p = data.product;
      const nomeEncontrado =
        p.product_name_pt || p.product_name || p.generic_name_pt || p.generic_name;
      if (nomeEncontrado && typeof nomeEncontrado === "string") {
        return {
          nome: nomeEncontrado.trim(),
          encontrado: true,
          origem: "openfoodfacts",
        };
      }
    }
  } catch {
    // Falha de rede ou timeout cai gracioso para desconhecido
  }

  return { nome: "", encontrado: false, origem: "desconhecido" };
}
