"use client";

import Link from "next/link";
import { useTransition } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { excluirLancamento, marcarComoPago } from "@/app/(app)/lancamentos/actions";

interface Props {
  id: string;
  statusPagamento: string;
}

export function LancamentoActions({ id, statusPagamento }: Props) {
  const [isPending, startTransition] = useTransition();

  function handleMarcarPago() {
    startTransition(async () => {
      await marcarComoPago(id);
    });
  }

  return (
    <div className="row-actions">
      <Link href={`/lancamentos/${id}/editar`} className="row-action-btn">
        ✏️ Editar
      </Link>
      {statusPagamento === "A Pagar" && (
        <button
          type="button"
          className="row-action-btn pago"
          onClick={handleMarcarPago}
          disabled={isPending}
        >
          ✅ Marcar pago
        </button>
      )}
      <ConfirmButton
        message="Excluir este lançamento?"
        onConfirm={() =>
          startTransition(async () => {
            await excluirLancamento(id);
          })
        }
        className="row-action-btn excluir"
        disabled={isPending}
      >
        🗑️ Excluir
      </ConfirmButton>
    </div>
  );
}
