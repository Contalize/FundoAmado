"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Categoria } from "@/lib/supabase/types";

interface Props {
  id: string;
  // Já filtradas pelo tipo do lançamento; a busca por texto é feita aqui.
  categorias: Categoria[];
  selecionada?: Categoria;
  onSelect: (categoriaId: string) => void;
}

// Combobox: o input busca e a lista abre por cima do formulário, sem empurrar o resto.
export function CategoriaPicker({ id, categorias, selecionada, onSelect }: Props) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [ativo, setAtivo] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listaRef = useRef<HTMLDivElement>(null);

  const grupos = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const mapa = new Map<string, Categoria[]>();
    for (const c of categorias) {
      if (termo && !c.nome.toLowerCase().includes(termo)) continue;
      const lista = mapa.get(c.nivel1) ?? [];
      lista.push(c);
      mapa.set(c.nivel1, lista);
    }
    return mapa;
  }, [categorias, busca]);
  // Ordem visual (grupo a grupo): é nela que as setas andam.
  const ordem = useMemo(() => [...grupos.values()].flat(), [grupos]);
  const ativa = ordem[ativo];

  useEffect(() => {
    if (aberto) listaRef.current?.querySelector('[data-ativo="true"]')?.scrollIntoView({ block: "nearest" });
  }, [aberto, ativo]);

  function fechar() {
    setAberto(false);
    setBusca("");
    setAtivo(0);
  }

  function escolher(c: Categoria) {
    onSelect(c.id);
    fechar();
  }

  return (
    <div className="cat-picker">
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={aberto}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={aberto && ativa ? `${id}-op-${ativa.id}` : undefined}
        className="form-control"
        placeholder={selecionada ? selecionada.nome : "Buscar categoria..."}
        // Fechado mostra a escolha; aberto mostra o que está sendo digitado.
        value={aberto ? busca : (selecionada?.nome ?? "")}
        spellCheck={false}
        autoComplete="off"
        onFocus={() => setAberto(true)}
        onClick={() => setAberto(true)}
        onBlur={fechar}
        onChange={(ev) => {
          setBusca(ev.target.value);
          setAberto(true);
          setAtivo(0);
        }}
        onKeyDown={(ev) => {
          if (ev.key === "ArrowDown") {
            ev.preventDefault();
            setAberto(true);
            setAtivo((i) => Math.min(i + 1, ordem.length - 1));
          } else if (ev.key === "ArrowUp") {
            ev.preventDefault();
            setAtivo((i) => Math.max(i - 1, 0));
          } else if (ev.key === "Enter" && aberto) {
            // Enter escolhe; sem isso ele enviaria o formulário no meio da busca.
            ev.preventDefault();
            if (ativa) escolher(ativa);
          } else if (ev.key === "Escape" && aberto) {
            ev.preventDefault();
            fechar();
          }
        }}
      />
      {aberto && (
        // mouseDown não pode tirar o foco do input, senão o blur fecharia a lista antes do clique.
        <div
          ref={listaRef}
          id={`${id}-lista`}
          role="listbox"
          className="cat-list"
          onMouseDown={(ev) => ev.preventDefault()}
        >
          {[...grupos.entries()].map(([nivel1, itens]) => (
            <div key={nivel1} role="group" aria-label={nivel1}>
              <div className="cat-group-label" aria-hidden>
                {nivel1}
              </div>
              {itens.map((c) => (
                <div
                  key={c.id}
                  id={`${id}-op-${c.id}`}
                  role="option"
                  aria-selected={selecionada?.id === c.id}
                  data-ativo={ativa?.id === c.id}
                  className={`cat-item ${selecionada?.id === c.id ? "active" : ""}`}
                  onClick={() => {
                    escolher(c);
                    // Toque: solta o foco pra baixar o teclado do celular.
                    inputRef.current?.blur();
                  }}
                >
                  {c.nome}
                </div>
              ))}
            </div>
          ))}
          {ordem.length === 0 && <div className="cat-group-label">Nenhuma categoria encontrada</div>}
        </div>
      )}
    </div>
  );
}
