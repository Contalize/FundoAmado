"use client";

import { useState, useTransition } from "react";
import { UserPlus } from "lucide-react";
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
    <div className="card convite">
      <div className="convite-texto">
        <div className="card-title">
          <UserPlus size={18} aria-hidden />
          Convidar alguém
        </div>
        <p className="list-meta">
          Gere um código para a outra pessoa entrar na mesma família e ver os mesmos dados.
        </p>
      </div>

      {code ? (
        <div className="convite-codigo">{code}</div>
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
