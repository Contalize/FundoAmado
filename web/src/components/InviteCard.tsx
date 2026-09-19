"use client";

import { useState, useTransition } from "react";
import { gerarConvite } from "@/app/(app)/convite-actions";

export function InviteCard() {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleGerar() {
    setError(null);
    startTransition(async () => {
      const res = await gerarConvite();
      if (res.error) setError(res.error);
      else setCode(res.code ?? null);
    });
  }

  return (
    <div className="card">
      <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>
        👋 Convidar parceiro(a)
      </div>
      <p style={{ fontSize: 12.5, color: "var(--grey)", marginBottom: 10 }}>
        Gere um código para a outra pessoa entrar na mesma família e ver os mesmos dados.
      </p>

      {code ? (
        <div
          style={{
            fontSize: 22,
            fontWeight: 800,
            letterSpacing: 2,
            textAlign: "center",
            padding: "12px 0",
            color: "var(--teal-dk)",
          }}
        >
          {code}
        </div>
      ) : (
        <button type="button" className="btn-submit" onClick={handleGerar} disabled={isPending}>
          {isPending ? "Gerando..." : "Gerar convite"}
        </button>
      )}

      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
