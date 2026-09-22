// Leitura de FormData nas actions: sempre com default e trim — o form pode mandar qualquer
// coisa (ou nada), então nada aqui confia no tipo/presença do campo.
export const texto = (formData: FormData, campo: string): string =>
  String(formData.get(campo) ?? "").trim();

export const numero = (formData: FormData, campo: string): number =>
  Number(formData.get(campo) ?? 0);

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
  const pct = Number(raw);
  return Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : null;
}
