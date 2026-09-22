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
