// Leitura de FormData nas actions: sempre com default e trim — o form pode mandar qualquer
// coisa (ou nada), então nada aqui confia no tipo/presença do campo.
export const texto = (formData: FormData, campo: string): string =>
  String(formData.get(campo) ?? "").trim();

// Teto de qualquer valor em dinheiro: o numeric(12, 2) do banco vai até 9.999.999.999,99.
export const VALOR_MAXIMO = 1e10;

// Número escrito em português, o único parser de dinheiro do app: "R$ 1.250,90" e "45,90" (vírgula decimal, ponto de
// milhar), "45.90" (ponto decimal) e "5.000" ou "25.000" (ponto seguido de exatamente 3 dígitos, sem vírgula, é milhar:
// era lido como R$ 5,00). Vazio = 0; o que não é número = NaN.
export function numeroBR(bruto: string): number {
  const limpo = bruto.replace(/[r$\s]/gi, "");
  if (!limpo) return 0;
  if (limpo.includes(",")) return Number(limpo.replace(/\./g, "").replace(",", "."));
  if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(limpo)) return Number(limpo.replace(/\./g, ""));
  return Number(limpo);
}

export const numero = (formData: FormData, campo: string): number => numeroBR(String(formData.get(campo) ?? "").trim());

// O mesmo parser para texto já lido (campos do cliente: sinal da cotação, renda do Regime, simuladores, o "+").
export const moedaParaNumero = (formatado: string): number => numeroBR(formatado.trim());

// Máscara automática de moeda da direita para a esquerda (estilo app de banco): "4590" → "45,90".
export function formatarMoedaInput(digitosOuTexto: string): string {
  const digitos = digitosOuTexto.replace(/\D/g, "");
  if (!digitos) return "";
  const centavos = Number(digitos.slice(0, 11));
  if (!centavos) return "";
  return (centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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
