// Uma célula de CSV para abrir no Excel/Planilhas em português (separador ";").
// Aspas duplicadas dentro de aspas e, contra "injeção de fórmula": o título de um lançamento é texto livre,
// então uma célula que comece com = + - @ (ou tab/CR) ganha um apóstrofo e vira texto, não fórmula.
export function celulaCsv(valor: unknown): string {
  let texto =
    valor === null || valor === undefined ? "" : typeof valor === "object" ? JSON.stringify(valor) : String(valor);
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[";\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

export const linhaCsv = (celulas: unknown[]): string => celulas.map(celulaCsv).join(";");
