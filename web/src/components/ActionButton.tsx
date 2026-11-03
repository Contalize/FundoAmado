"use client";

import { useTransition, type ReactNode } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { avisar } from "@/lib/avisos";

interface Props {
  action: () => Promise<{ error: string | null }>;
  label: ReactNode;
  // Quando o rótulo visível não diz o que o botão faz (ex.: "Marcar pago" em várias linhas).
  ariaLabel?: string;
  confirmMsg?: string;
  className?: string;
}

export function ActionButton({ action, label, ariaLabel, confirmMsg, className = "row-action-btn" }: Props) {
  const [isPending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const { error } = await action();
      if (error) avisar(error);
    });
  }

  if (confirmMsg) {
    return (
      <ConfirmButton message={confirmMsg} onConfirm={run} className={className} disabled={isPending}>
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
