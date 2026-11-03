// <h1> só para leitor de tela, nas páginas cujo título já aparece de outra forma (abas, cartão, nome do projeto).
// Quem navega por títulos precisa de exatamente um <h1> por página.
export function TituloDaPagina({ children }: { children: string }) {
  return <h1 className="sr-only">{children}</h1>;
}
