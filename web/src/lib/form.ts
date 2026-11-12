// Leitura de FormData nas actions: sempre com default e trim — o form pode mandar qualquer
// coisa (ou nada), então nada aqui confia no tipo/presença do campo.
export const texto = (formData: FormData, campo: string): string =>
  String(formData.get(campo) ?? "").trim();

export const numero = (formData: FormData, campo: string): number => {
  const bruto = String(formData.get(campo) ?? "").trim();
  if (!bruto) return 0;
  // Moeda estilo app de banco ("R$ 1.250,90") ou vírgula decimal ("45,90"): limpa R$, espaços e milhares.
  const limpo = bruto.replace(/[r$\s]/gi, "");
  if (limpo.includes(",")) return Number(limpo.replace(/\./g, "").replace(",", "."));
  return Number(limpo);
};

// Máscara automática de moeda da direita para a esquerda (estilo app de banco): "4590" → "45,90".
export function formatarMoedaInput(digitosOuTexto: string): string {
  const digitos = digitosOuTexto.replace(/\D/g, "");
  if (!digitos) return "";
  const centavos = Number(digitos.slice(0, 11));
  if (!centavos) return "";
  return (centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function moedaParaNumero(formatado: string): number {
  const limpo = formatado.replace(/[r$\s]/gi, "").trim();
  if (!limpo) return 0;
  if (limpo.includes(",")) return Number(limpo.replace(/\./g, "").replace(",", "."));
  return Number(limpo);
}

// Campo de texto opcional: string vazia vira null (não ""), pro banco gravar ausência de
// verdade em vez de string vazia.
export const opcional = (formData: FormData, campo: string): string | null =>
  texto(formData, campo) || null;

// Porcentagem 0..100 pra rateio entre o casal. Campo vazio ou fora da faixa é inválido —
// Number("") daria 0% e jogaria o valor todo pro outro lado do rateio em silêncio. Recebe o
// valor já extraído (não formData+campo) porque quem chama decide o que "ausente" significa:
// vira o default (criar) ou "não mexe" (editar).
export function porcentagem(raw: FormDataEntryValue | null): number | null {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  const pct = Number(raw.replace(",", "."));
  return Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : null;
}

// Id que vem da URL ou de um POST: só uuid vai para a consulta (qualquer outra coisa é ignorada).
export const ehUuid = (valor: unknown): valor is string =>
  typeof valor === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor);
