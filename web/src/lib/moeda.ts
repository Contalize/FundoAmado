// Máscara de moeda estilo app de banco (digitação da direita para a esquerda, sem precisar de vírgula):
// "590" → 5.90 ("5,90"), "4590" → 45.90 ("45,90").

export function digitosParaValor(bruto: string): number {
  const digitos = bruto.replace(/\D/g, "").slice(0, 11);
  if (!digitos) return 0;
  return Number(digitos) / 100;
}

export function formatarCentavosBRL(valor: number): string {
  if (!Number.isFinite(valor) || valor <= 0) return "";
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function valorParaenvio(valor: number): string {
  return Number.isFinite(valor) && valor > 0 ? valor.toFixed(2) : "";
}
