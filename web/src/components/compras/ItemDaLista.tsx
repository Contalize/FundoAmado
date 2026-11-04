"use client";

import { useOptimistic, useTransition } from "react";
import { Check } from "lucide-react";
import { alternarItem, excluirItem } from "@/app/(app)/compras/actions";
import { avisar } from "@/lib/avisos";
import { fmtBRL } from "@/lib/format";
import type { ItemCompra } from "@/lib/supabase/types";
import { EditarItem } from "./EditarItem";

// No mercado cada toque tem que responder na hora: marcar e remover mudam a tela antes do servidor
// responder e voltam sozinhos se ele recusar (useOptimistic). A linha só mostra; preço e o resto se corrigem no ⋯.
export function ItemDaLista({ item }: { item: ItemCompra }) {
  const [, startTransition] = useTransition();
  const [comprado, setComprado] = useOptimistic(item.comprado_em !== null);
  const [removido, setRemovido] = useOptimistic(false);

  function alternar() {
    startTransition(async () => {
      setComprado(!comprado);
      const { error } = await alternarItem(item.id, !comprado);
      if (error) avisar(error);
    });
  }

  function remover() {
    startTransition(async () => {
      setRemovido(true);
      const { error } = await excluirItem(item.id);
      if (error) avisar(error);
    });
  }

  if (removido) return null;

  const preco = item.preco != null ? fmtBRL(item.preco) : null;
  const detalhe = [item.quantidade, preco].filter(Boolean).map((d) => `, ${d}`).join("");
  return (
    <li className={`compra-item${comprado ? " feito" : ""}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={comprado}
        aria-label={`${item.nome}${detalhe}`}
        className="compra-check"
        onClick={alternar}
      >
        <span className="compra-box">{comprado && <Check size={16} strokeWidth={3} aria-hidden />}</span>
        <span className="compra-nome">
          {item.nome}
          {item.quantidade && <span className="compra-qtd"> · {item.quantidade}</span>}
          {preco && <span className="compra-qtd"> · {preco}</span>}
        </span>
      </button>
      <EditarItem item={item} onRemover={remover} />
    </li>
  );
}
