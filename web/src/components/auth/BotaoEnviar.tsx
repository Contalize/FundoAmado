"use client";

import { useFormStatus } from "react-dom";

export function BotaoEnviar({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn-submit" disabled={pending}>
      {pending ? pendingLabel : label}
    </button>
  );
}
