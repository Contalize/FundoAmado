"use client";

import { useState, useTransition, type ComponentProps, type FormEvent } from "react";

interface Props extends Omit<ComponentProps<"form">, "action" | "onSubmit"> {
  action: (formData: FormData) => Promise<{ error: string | null }>;
  // Limpa os campos só se der certo; com erro, o que foi digitado fica.
  resetOnSuccess?: boolean;
}

export function ActionForm({ action, resetOnSuccess, children, ...props }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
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
      {children}
      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
