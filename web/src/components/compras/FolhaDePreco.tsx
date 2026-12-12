"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { X } from "lucide-react";
import { atualizarPrecoQuantidade } from "@/app/(app)/compras/actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { tipoDePreco } from "@/lib/compras";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import type { ItemCompra } from "@/lib/supabase/types";

const EVENTO = "preco-na-compra";
const FECHOU = "preco-na-compra-fechou";
type Pedido = Pick<ItemCompra, "id" | "nome" | "quantidade">;

// Só abre com a compra em curso (o teclado subindo fora do mercado atrapalharia). A promessa resolve quando a folha
// fecha: um aviso com "Desfazer" mostrado antes ficaria atrás dela.
export function pedirPrecoNaCompra(item: Pedido): Promise<void> {
  if (!document.querySelector(".compra-pagina[data-mercado]")) return Promise.resolve();
  const fechou = new Promise<void>((resolve) => window.addEventListener(FECHOU, () => resolve(), { once: true }));
  window.dispatchEvent(new CustomEvent<Pedido>(EVENTO, { detail: { id: item.id, nome: item.nome, quantidade: item.quantidade } }));
  return fechou;
}

// Teclado numérico rápido para o item recém-marcado sem preço. Fica fora da linha do item, que muda de lugar.
export function FolhaDePreco() {
  const ref = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const [item, setItem] = useState<Pedido | null>(null);
  const [valor, setValor] = useState(0);

  useEffect(() => {
    const abrir = (e: Event) => {
      // Desenha e foca ainda dentro do toque: o iPhone só abre o teclado assim.
      flushSync(() => {
        setItem((e as CustomEvent<Pedido>).detail);
        setValor(0);
      });
      if (!ref.current?.open) ref.current?.showModal();
      campo.current?.focus();
    };
    window.addEventListener(EVENTO, abrir);
    return () => window.removeEventListener(EVENTO, abrir);
  }, []);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    ref.current?.close();
    if (!item || valor <= 0) return;
    const dados = new FormData();
    if (item.quantidade) dados.set("quantidade", item.quantidade);
    dados.set("preco", valor.toFixed(2));
    const { error } = await chamarAction(() => atualizarPrecoQuantidade(item.id, dados));
    if (error) avisar(error);
  }

  const tipo = tipoDePreco(item?.quantidade);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="preco-rapido-titulo"
      onClose={() => window.dispatchEvent(new Event(FECHOU))}
    >
      <div className="sheet-head">
        <h2 id="preco-rapido-titulo">Quanto custou {item?.nome}?</h2>
        <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
          <X size={20} aria-hidden />
        </button>
      </div>
      <form onSubmit={salvar}>
        <input
          ref={campo}
          type="text"
          inputMode="numeric"
          className="form-control compra-preco-grande"
          aria-label={tipo === "pacote" ? "Preço de cada um, em reais" : `Preço por ${tipo}, em reais`}
          placeholder={tipo === "pacote" ? "Preço de cada um" : `Preço por ${tipo}`}
          value={valor > 0 ? `R$ ${formatarCentavosBRL(valor)}` : ""}
          onChange={(e) => setValor(digitosParaValor(e.target.value))}
          enterKeyHint="done"
          autoComplete="off"
        />
        <button type="submit" className="btn-submit" disabled={valor <= 0}>
          Salvar preço
        </button>
        <button type="button" className="row-action-btn" style={{ width: "100%", marginTop: 8 }} onClick={() => ref.current?.close()}>
          Pular
        </button>
      </form>
    </dialog>
  );
}
