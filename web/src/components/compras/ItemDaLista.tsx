"use client";

import { useOptimistic, useTransition, type FocusEvent, type KeyboardEvent } from "react";
import { Check, X } from "lucide-react";
import { alternarItem, definirPreco, excluirItem } from "@/app/(app)/compras/actions";
import type { ItemCompra } from "@/lib/supabase/types";

// No mercado cada toque tem que responder na hora: marcar e remover mudam a tela antes do servidor
// responder e voltam sozinhos se ele recusar (useOptimistic).
export function ItemDaLista({ item }: { item: ItemCompra }) {
  const [, startTransition] = useTransition();
  const [comprado, setComprado] = useOptimistic(item.comprado_em !== null);
  const [removido, setRemovido] = useOptimistic(false);

  function alternar() {
    startTransition(async () => {
      setComprado(!comprado);
      const { error } = await alternarItem(item.id, !comprado);
      if (error) alert(error);
    });
  }

  function remover() {
    startTransition(async () => {
      setRemovido(true);
      const { error } = await excluirItem(item.id);
      if (error) alert(error);
    });
  }

  // O preço grava ao sair do campo (ou Enter), e só se mudou. Vazio apaga.
  function salvarPreco(e: FocusEvent<HTMLInputElement>) {
    // Texto que o navegador não entende como número (ex.: "6.9e") chega como "": não é "apagar o preço".
    if (e.currentTarget.validity.badInput) return;
    const bruto = e.currentTarget.value.trim();
    const novo = bruto === "" ? null : Number(bruto);
    if (novo === (item.preco ?? null)) return;
    startTransition(async () => {
      const { error } = await definirPreco(item.id, novo);
      if (error) alert(error);
    });
  }

  if (removido) return null;

  const detalhe = item.quantidade ? `, ${item.quantidade}` : "";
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
        </span>
      </button>
      {/* key: quando o preço muda no servidor (outro aparelho, ou o salvo agora), o campo recomeça dele. */}
      <input
        key={item.preco ?? "sem-preco"}
        type="number"
        inputMode="decimal"
        min="0"
        step="0.01"
        className="compra-preco"
        defaultValue={item.preco != null ? item.preco.toFixed(2) : ""}
        placeholder="R$"
        aria-label={`Preço de ${item.nome}`}
        onBlur={salvarPreco}
        onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <button type="button" className="compra-remover" aria-label={`Remover ${item.nome}`} onClick={remover}>
        <X size={18} aria-hidden />
      </button>
    </li>
  );
}
