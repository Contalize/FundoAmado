"use client";

import { useActionState, useEffect } from "react";
import Link from "next/link";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthCard } from "@/components/auth/AuthCard";
import { MensagemErro } from "@/components/auth/MensagemErro";
import { BotaoEnviar } from "@/components/auth/BotaoEnviar";
import { SENHA_MIN } from "@/lib/senha";
import { redefinirSenha, type AuthState } from "../actions";

const initial: AuthState = { error: null };

// tokenHash: o link do e-mail, quando veio pela URL; a action o confere só no envio (ver page.tsx).
export function RedefinirSenhaForm({ tokenHash }: { tokenHash?: string }) {
  const [state, formAction] = useActionState(redefinirSenha, initial);

  // O link vale até a senha ser enviada: fora da barra de endereço, ele não fica no histórico do navegador
  // (computador compartilhado). Quem recarregar a página abre de novo o link do e-mail.
  useEffect(() => {
    if (tokenHash) window.history.replaceState(null, "", window.location.pathname);
  }, [tokenHash]);

  return (
    <AuthCard
      action={formAction}
      titulo="Crie uma senha nova"
      // redefinirSenha encerra todas as sessões (signOut "global") e manda ao login: melhor saber antes de salvar.
      subtitulo="Ao salvar, a conta sai de todos os aparelhos, inclusive deste. Depois é só entrar com a senha nova."
      rodape={
        <>
          O link não funcionou? <Link href="/esqueci-senha">Pedir outro</Link>
        </>
      }
    >
      {tokenHash && <input type="hidden" name="token_hash" value={tokenHash} />}

      <div className="form-group">
        <label className="form-label" htmlFor="password">
          Nova senha <span>(mínimo {SENHA_MIN} caracteres)</span>
        </label>
        <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={SENHA_MIN} />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="confirmPassword">
          Confirmar nova senha
        </label>
        <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" required />
      </div>

      <MensagemErro erro={state.error} />

      <BotaoEnviar label="Salvar nova senha" pendingLabel="Salvando..." />
    </AuthCard>
  );
}
