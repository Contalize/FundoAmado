"use client";

import { useState, useTransition, type ComponentProps, type FormEvent } from "react";

interface Props extends Omit<ComponentProps<"form">, "action" | "onSubmit"> {
  action: (formData: FormData) => Promise<{ error: string | null }>;
  // Limpa os campos só se der certo; com erro, o que foi digitado fica.
  resetOnSuccess?: boolean;
}

export function ActionForm({ action, resetOnSuccess, children, ...props }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return; // duplo toque não cadastra duas vezes
    const form = e.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      const result = await action(formData);
      setError(result.error);
      if (!result.error && resetOnSuccess) form.reset();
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
