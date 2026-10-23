// Só roda no navegador: usa canvas e o cliente do Supabase com a sessão da pessoa.
import { createClient } from "@/lib/supabase/client";
import {
  BUCKET_COMPROVANTES,
  COMPROVANTE_MAX_BYTES,
  caminhoDoComprovante,
  dimensoesReduzidas,
  extensaoDoTipo,
} from "@/lib/comprovantes";

const LADO_MAXIMO = 1600;

// Foto: encolhe e converte para JPEG (respeitando a rotação da câmera). Se o navegador não conseguir
// decodificar, devolve o arquivo original e o limite de tamanho decide.
async function reduzirImagem(arquivo: File): Promise<Blob> {
  try {
    const imagem = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
    const { largura, altura } = dimensoesReduzidas(imagem.width, imagem.height, LADO_MAXIMO);
    const canvas = document.createElement("canvas");
    canvas.width = largura;
    canvas.height = altura;
    canvas.getContext("2d")?.drawImage(imagem, 0, 0, largura, altura);
    imagem.close();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.82));
    return blob ?? arquivo;
  } catch {
    return arquivo;
  }
}

export async function enviarComprovante(
  arquivo: File,
  householdId: string,
  lancamentoId: string,
): Promise<{ caminho: string } | { erro: string }> {
  if (!extensaoDoTipo(arquivo.type)) return { erro: "Use uma foto (JPG, PNG, WebP) ou um PDF." };

  const ehPdf = arquivo.type === "application/pdf";
  const blob = ehPdf ? arquivo : await reduzirImagem(arquivo);
  if (blob.size > COMPROVANTE_MAX_BYTES) return { erro: "O arquivo passa de 5 MB." };

  const ext = extensaoDoTipo(blob.type || arquivo.type);
  if (!ext) return { erro: "Formato não suportado." };

  const caminho = caminhoDoComprovante(householdId, lancamentoId, crypto.randomUUID(), ext);
  const { error } = await createClient()
    .storage.from(BUCKET_COMPROVANTES)
    .upload(caminho, blob, { contentType: blob.type || arquivo.type, upsert: false });
  if (error) return { erro: "Não foi possível enviar o arquivo. Tente de novo." };
  return { caminho };
}

// Se gravar o vínculo falhar depois do envio, tira o arquivo do Storage para não ficar solto.
export async function descartarEnvio(caminho: string) {
  await createClient().storage.from(BUCKET_COMPROVANTES).remove([caminho]);
}
