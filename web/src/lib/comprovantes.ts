// Comprovante de lançamento: arquivo no bucket privado "comprovantes" do Storage.
// O banco tem a mesma regra de caminho (constraint lancamentos_anexo_path_ck, migration 0007).

export const BUCKET_COMPROVANTES = "comprovantes";
export const COMPROVANTE_MAX_BYTES = 5 * 1024 * 1024;

// SVG fica de fora de propósito (pode carregar script).
const EXTENSOES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export const extensaoDoTipo = (mime: string): string | null => EXTENSOES[mime] ?? null;

// <família>/<lançamento>/<uuid>.<ext>: quem enxerga o lançamento enxerga o arquivo, e só ele.
export const caminhoDoComprovante = (householdId: string, lancamentoId: string, arquivoUuid: string, ext: string) =>
  `${householdId}/${lancamentoId}/${arquivoUuid}.${ext}`;

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

// O caminho pertence a ESTA família e a ESTE lançamento, com a forma exata esperada.
export function caminhoValido(caminho: string, householdId: string, lancamentoId: string): boolean {
  if (!new RegExp(`^${UUID}$`, "i").test(householdId) || !new RegExp(`^${UUID}$`, "i").test(lancamentoId)) return false;
  return new RegExp(`^${householdId}/${lancamentoId}/${UUID}\\.(jpg|png|webp|pdf)$`, "i").test(caminho);
}

// Foto de celular tem 3–8 MB: encolhida para no máximo `max` px no lado maior, vira ~300 KB.
export function dimensoesReduzidas(largura: number, altura: number, max: number) {
  const maior = Math.max(largura, altura);
  if (maior <= max) return { largura, altura };
  const fator = max / maior;
  return { largura: Math.round(largura * fator), altura: Math.round(altura * fator) };
}
