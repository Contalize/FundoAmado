// Cadastros que a família edita sozinha: categorias e formas de pagamento.

// Os 4 grupos (nivel1) que o app entende: é o grupo que decide em que tipo de lançamento a categoria
// aparece (categoriaServeTipo). Por isso a tela de edição não deixa trocar o grupo de uma categoria
// que já tem lançamentos: um gasto não pode virar "Receita" por baixo dos panos.
export const GRUPOS_CATEGORIA = ["Despesa Fixa", "Despesa Variável", "Investimento", "Receita"] as const;
export type GrupoCategoria = (typeof GRUPOS_CATEGORIA)[number];

export const ehGrupoCategoria = (valor: unknown): valor is GrupoCategoria =>
  typeof valor === "string" && (GRUPOS_CATEGORIA as readonly string[]).includes(valor);

// Nome de categoria ou forma: aparado, espaços repetidos viram um só, de 1 a 60 caracteres.
export function nomeDeCadastro(bruto: string): string | null {
  const nome = bruto.replace(/\s+/g, " ").trim();
  return nome.length >= 1 && nome.length <= 60 ? nome : null;
}

// "Crédito" é o que liga o parcelamento no formulário e o status dos fixos no cartão: trocar o
// nome ou apagar quebraria os dois, então esta forma fica protegida.
export const formaEhCredito = (nome: string): boolean => nome.trim().toLowerCase() === "crédito";
