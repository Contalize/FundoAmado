"use client";

import type { ReactNode } from "react";

interface Props {
  rotulo: string;
  // `completo`: nome inteiro para leitor de tela quando o texto do botão é abreviado.
  opcoes: { id: string; nome: string; completo?: string }[];
  valor: string;
  onChange: (id: string) => void;
  // Botões extras no fim da fileira (ex.: "Outra…").
  children?: ReactNode;
}

// Escolha de uma opção entre poucas: todas à vista e um toque só (menu suspenso são dois).
export function Chips({ rotulo, opcoes, valor, onChange, children }: Props) {
  return (
    <div className="chips" role="group" aria-label={rotulo}>
      {opcoes.map((o) => (
        <button
          key={o.id}
          type="button"
          className="chip"
          aria-label={o.completo}
          aria-pressed={o.id === valor}
          onClick={() => onChange(o.id)}
        >
          {o.nome}
        </button>
      ))}
      {children}
    </div>
  );
}
