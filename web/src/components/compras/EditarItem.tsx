"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Ellipsis, Trash2, X } from "lucide-react";
import { editarItem } from "@/app/(app)/compras/actions";
import { chamarAction } from "@/lib/chamar-action";
import { SECOES } from "@/lib/compras";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import type { ItemCompra } from "@/lib/supabase/types";

interface Props {
  item: ItemCompra;
  onRemover: () => void;
}

export function EditarItem({ item, onRemover }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [precoValor, setPrecoValor] = useState<number>(item.preco ?? 0);
  const [precoDisplay, setPrecoDisplay] = useState<string>(
    item.preco != null && item.preco > 0 ? formatarCentavosBRL(item.preco) : "",
  );
  const [secao, setSecao] = useState<ItemCompra["secao"]>(item.secao);

  function atualizarMoeda(bruto: string) {
    const num = digitosParaValor(bruto);
    setPrecoValor(num);
    setPrecoDisplay(formatarCentavosBRL(num));
  }

  function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    startTransition(async () => {
      const { error } = await chamarAction(() => editarItem(item.id, dados));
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
          setPrecoValor(item.preco ?? 0);
          setPrecoDisplay(item.preco != null && item.preco > 0 ? formatarCentavosBRL(item.preco) : "");
          setSecao(item.secao);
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
              type="text"
              inputMode="decimal"
              className="form-control"
              value={precoDisplay}
              onChange={(e) => atualizarMoeda(e.target.value)}
              placeholder="0,00"
            />
            <input
              type="hidden"
              name="preco"
              value={precoValor > 0 ? precoValor.toFixed(2) : ""}
            />
          </div>
          <div className="form-group">
            <span className="form-label">Seção do mercado</span>
            <div className="chips" role="group" aria-label="Seção do mercado">
              {SECOES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="chip"
                  aria-pressed={secao === s}
                  onClick={() => setSecao(s)}
                >
                  {s}
                </button>
              ))}
            </div>
            <input type="hidden" name="secao" value={secao} />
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
