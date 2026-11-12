"use client";

import { useState, useTransition, type ComponentProps, type FormEvent } from "react";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";

interface Props extends Omit<ComponentProps<"form">, "action" | "onSubmit"> {
  action: (formData: FormData) => Promise<{ error: string | null }>;
  // Limpa os campos só se der certo; com erro, o que foi digitado fica.
  resetOnSuccess?: boolean;
  // Aviso depois de dar certo, quando o resultado aparece longe do botão (ex.: "Orçamento salvo.").
  okMsg?: string;
}

export function ActionForm({ action, resetOnSuccess, okMsg, children, ...props }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return; // duplo toque não cadastra duas vezes
    const form = e.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      const result = await chamarAction(() => action(formData));
      setError(result.error);
      if (!result.error && resetOnSuccess) form.reset();
      if (!result.error && okMsg) avisar(okMsg);
    });
  }

  return (
    <form {...props} onSubmit={handleSubmit}>
      {/* fieldset desabilita os campos e o botão enquanto envia */}
      <fieldset disabled={pending} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        {children}
      </fieldset>
      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
