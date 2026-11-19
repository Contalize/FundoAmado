"use client";

import { useTransition, type ReactNode } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import type { PagamentoAnterior } from "@/lib/pagamento";
import { avisarPagamento } from "@/lib/pagamento-cliente";

interface Props {
  action: () => Promise<{ error: string | null; anteriores?: PagamentoAnterior[] }>;
  label: ReactNode;
  // Quando o rótulo visível não diz o que o botão faz (ex.: "Marcar pago" em várias linhas).
  ariaLabel?: string;
  confirmMsg?: string;
  // Aviso depois de dar certo, para o que muda fora da tela ou some em silêncio (ex.: "Fixas lançadas.").
  okMsg?: string;
  className?: string;
}

export function ActionButton({ action, label, ariaLabel, confirmMsg, okMsg, className = "row-action-btn" }: Props) {
  const [isPending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const resultado = await chamarAction(action);
      if (resultado.error) avisar(resultado.error);
      // Só as ações de pagamento devolvem `anteriores`: confirmam e oferecem Desfazer.
      else if ("anteriores" in resultado && resultado.anteriores) {
        avisarPagamento(resultado.anteriores, "Marcado como pago.");
      } else if (okMsg) avisar(okMsg);
    });
  }

  if (confirmMsg) {
    return (
      <ConfirmButton message={confirmMsg} onConfirm={run} className={className} disabled={isPending} label={ariaLabel}>
        {label}
      </ConfirmButton>
    );
  }

  return (
    <button type="button" className={className} onClick={run} disabled={isPending} aria-label={ariaLabel}>
      {label}
    </button>
  );
}
