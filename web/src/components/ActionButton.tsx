"use client";

import { useTransition } from "react";

interface Props {
  action: () => Promise<void>;
  label: string;
  confirmMsg?: string;
  className?: string;
}

export function ActionButton({ action, label, confirmMsg, className = "row-action-btn" }: Props) {
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    if (confirmMsg && !confirm(confirmMsg)) return;
    startTransition(async () => {
      await action();
    });
  }

  return (
    <button type="button" className={className} onClick={handleClick} disabled={isPending}>
      {label}
    </button>
  );
}
