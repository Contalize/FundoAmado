"use client";

import { useTransition } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";

interface Props {
  action: () => Promise<{ error: string | null }>;
  label: string;
  confirmMsg?: string;
  className?: string;
}

export function ActionButton({ action, label, confirmMsg, className = "row-action-btn" }: Props) {
  const [isPending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const { error } = await action();
      if (error) alert(error);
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
    <button type="button" className={className} onClick={run} disabled={isPending}>
      {label}
    </button>
  );
}
