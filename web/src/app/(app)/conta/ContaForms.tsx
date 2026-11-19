"use client";

import { useActionState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { MensagemErro } from "@/components/auth/MensagemErro";
import { BotaoEnviar } from "@/components/auth/BotaoEnviar";
import { SENHA_MIN } from "@/lib/senha";
import { atualizarNome, trocarSenha, type ContaState } from "./actions";

const initial: ContaState = { error: null };

export function FormNome({ displayName }: { displayName: string }) {
  const [state, formAction] = useActionState(atualizarNome, initial);

  return (
    <form action={formAction} onReset={(e) => e.preventDefault()} className="card">
      <div className="form-group">
        <label className="form-label" htmlFor="displayName">
          Seu nome
        </label>
        <input
          id="displayName"
          name="displayName"
          type="text"
          className="form-control"
          required
          maxLength={60}
          defaultValue={displayName}
        />
      </div>
      <MensagemErro erro={state.error} />
      {state.ok && !state.error && (
        <p style={{ fontSize: 12.5, color: "var(--casal)", margin: "0 0 12px" }}>Nome salvo.</p>
      )}
      <BotaoEnviar label="Salvar nome" pendingLabel="Salvando..." />
    </form>
  );
}

export function FormSenha() {
  const [state, formAction] = useActionState(trocarSenha, initial);

  return (
    <form action={formAction} onReset={(e) => e.preventDefault()} className="card">
      <div className="form-group">
        <label className="form-label" htmlFor="senhaAtual">
          Senha atual
        </label>
        <PasswordInput id="senhaAtual" name="senhaAtual" autoComplete="current-password" required />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="novaSenha">
          Nova senha
        </label>
        <PasswordInput id="novaSenha" name="novaSenha" autoComplete="new-password" required minLength={SENHA_MIN} />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="confirmarSenha">
          Confirmar nova senha
        </label>
        <PasswordInput id="confirmarSenha" name="confirmarSenha" autoComplete="new-password" required />
      </div>
      <MensagemErro erro={state.error} />
      {state.ok && !state.error && (
        <p style={{ fontSize: 12.5, color: "var(--casal)", margin: "0 0 12px" }}>Senha atualizada.</p>
      )}
      <BotaoEnviar label="Trocar senha" pendingLabel="Salvando..." />
    </form>
  );
}
