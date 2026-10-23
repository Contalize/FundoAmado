"use client";

import { useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { Categoria } from "@/lib/supabase/types";
import { Chips } from "./Chips";

interface Props {
  id: string;
  // Já filtradas pelo tipo do lançamento; a busca por texto é feita aqui.
  categorias: Categoria[];
  // Ids das mais usadas (já na ordem), mostrados como atalhos.
  frequentes: string[];
  selecionada?: Categoria;
  onSelect: (categoriaId: string) => void;
}

// "Moradia - Manutenção" → "Manutenção": o atalho cabe em menos linhas e quem usa a categoria
// toda semana não precisa do prefixo. A lista completa continua mostrando o nome inteiro.
const abreviar = (nome: string) => (nome.includes(" - ") ? nome.slice(nome.indexOf(" - ") + 3) : nome);

// Atalhos com as categorias mais usadas; "Outra…" abre a lista completa, com busca, numa folha
// por cima da tela (<dialog> nativo: foco preso, Esc fecha, fundo inerte).
export function CategoriaPicker({ id, categorias, frequentes, selecionada, onSelect }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busca, setBusca] = useState("");

  const atalhos = useMemo(() => {
    const porId = new Map(categorias.map((c) => [c.id, c]));
    const lista = frequentes.map((f) => porId.get(f)).filter((c): c is Categoria => !!c);
    // A escolhida sempre aparece, mesmo fora das mais usadas.
    return selecionada && !lista.some((c) => c.id === selecionada.id) ? [selecionada, ...lista] : lista;
  }, [categorias, frequentes, selecionada]);

  const grupos = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const mapa = new Map<string, Categoria[]>();
    for (const c of categorias) {
      if (termo && !c.nome.toLowerCase().includes(termo)) continue;
      mapa.set(c.nivel1, [...(mapa.get(c.nivel1) ?? []), c]);
    }
    return mapa;
  }, [categorias, busca]);

  function abrir() {
    setBusca("");
    ref.current?.showModal();
  }

  function escolher(c: Categoria) {
    onSelect(c.id);
    ref.current?.close();
  }

  return (
    <>
      <Chips
        rotulo="Categoria"
        opcoes={atalhos.map((c) => ({ id: c.id, nome: abreviar(c.nome), completo: c.nome }))}
        valor={selecionada?.id ?? ""}
        onChange={onSelect}
      >
        <button type="button" id={id} className="chip outra" aria-haspopup="dialog" onClick={abrir}>
          <Search size={16} aria-hidden /> Outra…
        </button>
      </Chips>

      <dialog
        ref={ref}
        className="sheet"
        aria-labelledby={`${id}-titulo`}
        // Toque no fundo escuro (o próprio <dialog>, fora do conteúdo) fecha.
        onClick={(ev) => {
          if (ev.target === ev.currentTarget) ref.current?.close();
        }}
      >
        <div className="sheet-head">
          <h2 id={`${id}-titulo`}>Categoria</h2>
          <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </div>
        <input
          type="search"
          className="form-control"
          placeholder="Buscar categoria..."
          aria-label="Buscar categoria"
          value={busca}
          onChange={(ev) => setBusca(ev.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <div className="sheet-list">
          {[...grupos.entries()].map(([nivel1, itens]) => (
            <div key={nivel1} role="group" aria-label={nivel1}>
              <div className="cat-group-label" aria-hidden>
                {nivel1}
              </div>
              {itens.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`cat-item ${selecionada?.id === c.id ? "active" : ""}`}
                  aria-pressed={selecionada?.id === c.id}
                  onClick={() => escolher(c)}
                >
                  {c.nome}
                </button>
              ))}
            </div>
          ))}
          {grupos.size === 0 && <p className="cat-group-label">Nenhuma categoria encontrada</p>}
        </div>
      </dialog>
    </>
  );
}
