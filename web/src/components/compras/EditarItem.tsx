"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Ellipsis, Trash2, X } from "lucide-react";
import { editarItem } from "@/app/(app)/compras/actions";
import { SECOES } from "@/lib/compras";
import type { ItemCompra } from "@/lib/supabase/types";

interface Props {
  item: ItemCompra;
  onRemover: () => void;
}

// Botão "⋯" da linha: abre uma folha (<dialog> nativo: foco preso, Esc, fundo inerte) para corrigir nome,
// quantidade, seção e preço, ou remover o item.
export function EditarItem({ item, onRemover }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    startTransition(async () => {
      const { error } = await editarItem(item.id, dados);
      setErro(error);
      if (!error) ref.current?.close();
    });
  }

  return (
    <>
      <button
        type="button"
        className="compra-remover"
        aria-label={`Editar ou remover ${item.nome}`}
        onClick={() => {
          setErro(null);
          ref.current?.showModal();
        }}
      >
        <Ellipsis size={20} aria-hidden />
      </button>
      <dialog ref={ref} className="sheet" aria-labelledby={titulo}>
        <div className="sheet-head">
          <h2 id={titulo}>Editar item</h2>
          <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </div>
        {/* key: se o item mudar em outro aparelho, o formulário recomeça dos valores novos. */}
        <form key={`${item.nome}|${item.quantidade}|${item.secao}|${item.preco}`} onSubmit={salvar}>
          <div className="form-group">
            <label className="form-label" htmlFor={`${titulo}-nome`}>
              Item
            </label>
            <input
              id={`${titulo}-nome`}
              name="nome"
              className="form-control"
              defaultValue={item.nome}
              maxLength={80}
              autoComplete="off"
              autoFocus
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor={`${titulo}-qtd`}>
              Quantidade <span>(opcional)</span>
            </label>
            <input
              id={`${titulo}-qtd`}
              name="quantidade"
              className="form-control"
              defaultValue={item.quantidade ?? ""}
              placeholder="Ex.: 2 kg"
              maxLength={30}
              autoComplete="off"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor={`${titulo}-preco`}>
              Preço em R$ <span>(opcional)</span>
            </label>
            <input
              id={`${titulo}-preco`}
              name="preco"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              className="form-control"
              defaultValue={item.preco != null ? item.preco.toFixed(2) : ""}
              placeholder="Ex.: 6,90"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor={`${titulo}-secao`}>
              Seção do mercado
            </label>
            <select id={`${titulo}-secao`} name="secao" className="form-control" defaultValue={item.secao}>
              {SECOES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          {erro && (
            <p className="login-error" role="alert">
              {erro}
            </p>
          )}
          <button type="submit" className="btn-submit" disabled={pending}>
            Salvar
          </button>
        </form>
        <button
          type="button"
          className="row-action-btn excluir compra-remover-item"
          onClick={() => {
            ref.current?.close();
            onRemover();
          }}
        >
          <Trash2 size={16} aria-hidden /> Remover da lista
        </button>
      </dialog>
    </>
  );
}
