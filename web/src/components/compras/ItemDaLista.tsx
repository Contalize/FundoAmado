"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { alternarItem, atualizarPrecoQuantidade, excluirItem } from "@/app/(app)/compras/actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { multiplicadorQuantidade, variacaoPreco } from "@/lib/compras";
import { fmtBRL } from "@/lib/format";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import type { ItemCompra } from "@/lib/supabase/types";
import { EditarItem } from "./EditarItem";

// Fricção Zero no Mercado:
// - Marcar checkbox responde em < 50ms (useOptimistic), já usa o último preço do catálogo/histórico e mostra Toast com "Desfazer".
// - Só se o preço mudou na gôndola, um toque no preço abre o campo inline na própria linha com máscara de moeda (R$ 0,00 da direita para a esquerda).
export function ItemDaLista({
  item,
  precoReferencia,
}: {
  item: ItemCompra;
  precoReferencia?: number | null;
}) {
  const [, startTransition] = useTransition();
  const [comprado, setComprado] = useOptimistic(item.comprado_em !== null);
  const [precoOtimista, setPrecoOtimista] = useOptimistic(item.preco ?? null);
  const [removido, setRemovido] = useOptimistic(false);
  const [editandoPreco, setEditandoPreco] = useState(false);
  const [valorMoeda, setValorMoeda] = useState<number>(item.preco ?? 0);

  function alternar() {
    const proximo = !comprado;
    startTransition(async () => {
      setComprado(proximo);
      const { error } = await chamarAction(() => alternarItem(item.id, proximo));
      if (error) {
        avisar(error);
      } else {
        avisar(proximo ? `No carrinho: ${item.nome}` : `Voltou para a lista: ${item.nome}`, {
          rotulo: "Desfazer",
          aoTocar: () => {
            startTransition(async () => {
              const { error } = await chamarAction(() => alternarItem(item.id, !proximo));
              if (error) avisar(error);
            });
          },
        });
      }
    });
  }

  function remover() {
    startTransition(async () => {
      setRemovido(true);
      const { error } = await chamarAction(() => excluirItem(item.id));
      if (error) avisar(error);
    });
  }

  function salvarPrecoInline(novoValor: number) {
    setEditandoPreco(false);
    const precoAnterior = item.preco ?? null;
    if (novoValor <= 0 && precoAnterior === null) return;
    if (novoValor === precoAnterior) return;

    const fd = new FormData();
    if (item.quantidade) fd.set("quantidade", item.quantidade);
    fd.set("preco", novoValor > 0 ? novoValor.toFixed(2) : "");

    startTransition(async () => {
      setPrecoOtimista(novoValor > 0 ? novoValor : null);
      const { error } = await chamarAction(() => atualizarPrecoQuantidade(item.id, fd));
      if (error) {
        avisar(error);
      } else {
        avisar(`Preço de ${item.nome}: ${novoValor > 0 ? fmtBRL(novoValor) : "removido"}`, {
          rotulo: "Desfazer",
          aoTocar: () => {
            const fdRevert = new FormData();
            if (item.quantidade) fdRevert.set("quantidade", item.quantidade);
            fdRevert.set("preco", precoAnterior != null ? precoAnterior.toFixed(2) : "");
            startTransition(async () => {
              const { error } = await chamarAction(() => atualizarPrecoQuantidade(item.id, fdRevert));
              if (error) avisar(error);
            });
          },
        });
      }
    });
  }

  if (removido) return null;

  const mult = multiplicadorQuantidade(item.quantidade);
  const precoUnit = precoOtimista != null ? fmtBRL(precoOtimista) : null;
  const subtotal = precoOtimista != null && mult !== 1 ? fmtBRL(Math.round(mult * precoOtimista * 100) / 100) : null;
  const variacao = variacaoPreco(precoOtimista, precoReferencia);
  const detalhe = [item.quantidade, precoUnit].filter(Boolean).map((d) => `, ${d}`).join("");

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
          {subtotal && <span className="compra-qtd"> · {subtotal}</span>}
          {variacao?.subiuMuito && (
            <span
              className="compra-qtd"
              title={`Último preço pago: ${fmtBRL(precoReferencia ?? 0)}`}
              style={{ color: "var(--amber)", fontWeight: 700 }}
            >
              {" "}
              · ▲ +{variacao.diffPct}% vs último ({fmtBRL(precoReferencia ?? 0)})
            </span>
          )}
          {variacao?.maisBarato && (
            <span
              className="compra-qtd"
              title={`Último preço pago: ${fmtBRL(precoReferencia ?? 0)}`}
              style={{ color: "var(--casal)", fontWeight: 700 }}
            >
              {" "}
              · ▼ {variacao.diffPct}% ({fmtBRL(precoReferencia ?? 0)})
            </span>
          )}
        </span>
      </button>

      {editandoPreco ? (
        <input
          type="text"
          inputMode="numeric"
          aria-label={`Preço unitário de ${item.nome} em reais`}
          value={valorMoeda > 0 ? `R$ ${formatarCentavosBRL(valorMoeda)}` : ""}
          placeholder="R$ 0,00"
          autoFocus
          onChange={(e) => setValorMoeda(digitosParaValor(e.target.value))}
          onBlur={() => salvarPrecoInline(valorMoeda)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              salvarPrecoInline(valorMoeda);
            } else if (e.key === "Escape") {
              setEditandoPreco(false);
            }
          }}
          style={{
            width: 96,
            minHeight: 36,
            padding: "2px 8px",
            fontSize: 13,
            fontWeight: 700,
            textAlign: "right",
            borderRadius: 6,
            border: "1px solid var(--casal)",
            background: "var(--card-bg)",
            color: "var(--ink)",
          }}
        />
      ) : (
        <button
          type="button"
          className="chip"
          aria-label={`Alterar preço de ${item.nome}`}
          onClick={() => {
            setValorMoeda(precoOtimista ?? 0);
            setEditandoPreco(true);
          }}
          style={{
            minHeight: 32,
            padding: "2px 10px",
            fontSize: 12,
            fontWeight: 700,
            flex: "none",
            color: precoUnit ? "var(--casal)" : "var(--ink-3)",
          }}
        >
          {precoUnit ?? "R$ —"}
        </button>
      )}

      <EditarItem item={item} onRemover={remover} />
    </li>
  );
}
