import type { ReactNode } from "react";

// Cabeçalho de página: título à esquerda, controle da tela (ex.: o seletor de mês) à direita.
export function PageHead({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <h1 className="page-title">{titulo}</h1>
      {children}
    </div>
  );
}
