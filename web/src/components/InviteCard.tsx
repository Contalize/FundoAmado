"use client";

import { useState, useTransition } from "react";
import { UserPlus } from "lucide-react";
import { gerarConvite } from "@/app/(app)/convite-actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";

export function InviteCard() {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleGerar() {
    setError(null);
    startTransition(async () => {
      // Sem conexão vira aviso em vez de derrubar a página.
      const res = await chamarAction(async () => {
        const r = await gerarConvite();
        return { error: r.error ?? null, code: r.code };
      });
      if (res.error) setError(res.error);
      else setCode(("code" in res && res.code) || null);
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
        <>
          <div className="convite-codigo">{code}</div>
          <BotaoCopiarCodigo codigo={code} className="btn-submit" />
        </>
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

// Também no cartão do convite pendente (/convites), que substitui este depois de gerar.
// A área de transferência pode ser negada (permissão, página sem HTTPS): o código segue visível para copiar à mão.
export function BotaoCopiarCodigo({ codigo, className }: { codigo: string; className: string }) {
  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo);
      avisar("Código copiado.");
    } catch {
      avisar("Não consegui copiar. Selecione o código e copie.");
    }
  }
  return (
    <button type="button" className={className} onClick={copiar}>
      Copiar código
    </button>
  );
}
