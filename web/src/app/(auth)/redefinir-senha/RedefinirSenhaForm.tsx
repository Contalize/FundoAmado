"use client";

import { useActionState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthCard } from "@/components/auth/AuthCard";
import { MensagemErro } from "@/components/auth/MensagemErro";
import { BotaoEnviar } from "@/components/auth/BotaoEnviar";
import { SENHA_MIN } from "@/lib/senha";
import { redefinirSenha, type AuthState } from "../actions";

const initial: AuthState = { error: null };

export function RedefinirSenhaForm() {
  const [state, formAction] = useActionState(redefinirSenha, initial);

  return (
    <AuthCard action={formAction}>
      <div className="login-title">Nova senha</div>
      <div className="login-subtitle">Escolha uma nova senha para sua conta</div>

      <div className="form-group">
        <label className="form-label" htmlFor="password">
          Nova senha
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
