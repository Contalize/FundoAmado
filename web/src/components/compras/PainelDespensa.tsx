"use client";

import { useRef, useState, useTransition } from "react";
import { AlertTriangle, Package, Plus, RotateCcw, ShoppingCart, Trash2 } from "lucide-react";
import { excluirItem } from "@/app/(app)/compras/actions";
import {
  adicionarItemDespensa,
  ajustarEstoqueDespensa,
  excluirItemDespensa,
  reporDaDespensaParaLista,
} from "@/app/(app)/compras/despensa-actions";
import { ActionForm } from "@/components/ActionForm";
import { ConfirmButton } from "@/components/ConfirmButton";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";

export interface ItemDespensa {
  id: string;
  name: string;
  barcode_ean: string | null;
  quantity: number;
  min_quantity: number;
  unit: string | null;
}

// Ciclo Automático Despensa ➔ Lista de Compras (1 toque ou swipe para a direita):
// tocar em "Acabou / Repor" envia direto para a Lista de Compras ativa com a quantidade padrão e mostra Toast com "Desfazer".
export function PainelDespensa({ listaId, itens }: { listaId: string; itens: ItemDespensa[] }) {
  const [pending, startTransition] = useTransition();
  const [repostosIds, setRepostosIds] = useState<string[]>([]);
  const toqueInicio = useRef<{ x: number; y: number } | null>(null);
  const alertas = itens.filter((i) => i.min_quantity > 0 && i.quantity <= i.min_quantity && !repostosIds.includes(i.id));

  function acabouRepor(item: ItemDespensa) {
    const qtdAnterior = Number(item.quantity);
    const qtdPadrao = `${Math.max(1, Number(item.min_quantity) || 1)}${item.unit && item.unit !== "un" ? ` ${item.unit}` : ""}`;
    setRepostosIds((atual) => [...atual, item.id]);

    startTransition(async () => {
      const r = await chamarAction(() => reporDaDespensaParaLista(item.id, listaId, item.name, qtdPadrao));
      if (r.error) {
        avisar(r.error);
        setRepostosIds((atual) => atual.filter((id) => id !== item.id));
      } else {
        const idsLista = ("itemCompraIds" in r ? r.itemCompraIds : undefined) ?? [];
        avisar(`${item.name} enviado para a lista de compras`, {
          rotulo: "Desfazer",
          aoTocar: () => {
            setRepostosIds((atual) => atual.filter((id) => id !== item.id));
            startTransition(async () => {
              const adj = await chamarAction(() => ajustarEstoqueDespensa(item.id, qtdAnterior));
              const rs = await Promise.all(idsLista.map((id: string) => chamarAction(() => excluirItem(id))));
              const erro = adj.error ?? rs.find((r) => r.error)?.error;
              if (erro) avisar(erro);
            });
          },
        });
      }
    });
  }

  function remover(item: ItemDespensa) {
    startTransition(async () => {
      const { error } = await chamarAction(() => excluirItemDespensa(item.id));
      if (error) avisar(error);
    });
  }

  return (
    <details className="card" open={alertas.length > 0}>
      <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}>
        <Package size={16} aria-hidden />
        <span>Despensa e reposição rápida ({itens.length})</span>
        {alertas.length > 0 && (
          <span style={{ color: "var(--amber)", fontSize: 12, marginLeft: "auto" }}>
            <AlertTriangle size={14} style={{ display: "inline", verticalAlign: "middle" }} aria-hidden />{" "}
            {alertas.length} para repor
          </span>
        )}
      </summary>

      {/* Quick Add de linha única para a despensa */}
      <ActionForm action={adicionarItemDespensa} resetOnSuccess style={{ marginTop: 10 }}>
        <div className="compra-add-linha">
          <input
            name="name"
            className="form-control"
            placeholder="Adicionar à despensa (ex.: 2 kg Arroz, 6 Leite)"
            aria-label="Adicionar item à despensa em linha única"
            maxLength={80}
            autoComplete="off"
            required
          />
          <button type="submit" className="compra-add-btn" aria-label="Salvar na despensa">
            <Plus size={20} aria-hidden />
          </button>
        </div>
      </ActionForm>

      {alertas.length > 0 && (
        <div className="compra-frequentes" style={{ marginTop: 10 }}>
          <span className="compra-frequentes-titulo">Estoque baixo · 1 toque para repor na lista</span>
          <div className="chips" role="group" aria-label="Alertas de estoque da despensa">
            {alertas.map((a) => (
              <button
                key={a.id}
                type="button"
                className="chip"
                disabled={pending}
                onClick={() => acabouRepor(a)}
              >
                <ShoppingCart size={14} aria-hidden /> Repor {a.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {itens.length > 0 && (
        <ul className="compra-lista" style={{ marginTop: 10 }}>
          {itens.map((i) => {
            const baixo = (i.min_quantity > 0 && i.quantity <= i.min_quantity) || repostosIds.includes(i.id);
            return (
              <li
                key={i.id}
                className="compra-item"
                style={{ padding: "8px 0", gap: 8 }}
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  toqueInicio.current = t ? { x: t.clientX, y: t.clientY } : null;
                }}
                onTouchEnd={(e) => {
                  const inicio = toqueInicio.current;
                  const fim = e.changedTouches[0];
                  // Só o arrasto para a direita e quase na horizontal: rolar a lista na diagonal não zera o estoque.
                  if (inicio && fim && fim.clientX - inicio.x > 65 && Math.abs(fim.clientY - inicio.y) < 30) {
                    acabouRepor(i);
                  }
                  toqueInicio.current = null;
                }}
              >
                <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
                  {i.name}
                  <span className="compra-qtd" style={{ color: baixo ? "var(--amber)" : undefined }}>
                    {" "}
                    · {repostosIds.includes(i.id) ? "0" : i.quantity} {i.unit ?? "un"}
                    {baixo && " · repor"}
                  </span>
                </span>
                <button
                  type="button"
                  className="row-action-btn pago"
                  disabled={pending}
                  onClick={() => acabouRepor(i)}
                  style={{ padding: "0 10px", fontSize: 12 }}
                >
                  <RotateCcw size={13} aria-hidden /> Acabou / Repor
                </button>
                <ConfirmButton
                  message={`Remover "${i.name}" da despensa?`}
                  className="row-action-btn excluir"
                  label={`Remover ${i.name} da despensa`}
                  disabled={pending}
                  onConfirm={() => remover(i)}
                >
                  <Trash2 size={14} aria-hidden />
                </ConfirmButton>
              </li>
            );
          })}
        </ul>
      )}
    </details>
  );
}
