"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthCard } from "@/components/auth/AuthCard";
import { CampoEmail } from "@/components/auth/CampoEmail";
import { MensagemErro } from "@/components/auth/MensagemErro";
import { BotaoEnviar } from "@/components/auth/BotaoEnviar";
import { entrar, type AuthState } from "../actions";

const LINK_INVALIDO =
  'Esse link é inválido ou já expirou. Para redefinir a senha, peça um novo em "Esqueci minha senha".';

// linkInvalido: /auth/confirm manda pra cá com ?erro=link-invalido quando o token falha.
export function LoginForm({ linkInvalido }: { linkInvalido: boolean }) {
  const initial: AuthState = { error: linkInvalido ? LINK_INVALIDO : null };
  const [state, formAction] = useActionState(entrar, initial);

  return (
    <AuthCard action={formAction}>
      <Logo />
      <h1 className="sr-only">Entrar</h1>
      <div className="login-subtitle">Entre com seu e-mail e senha</div>

      <CampoEmail />

      <div className="form-group">
        <label className="form-label" htmlFor="password">
          Senha
        </label>
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
      </div>

      <MensagemErro erro={state.error} />

      <BotaoEnviar label="Entrar" pendingLabel="Entrando..." />

      <p className="login-switch">
        <Link href="/esqueci-senha">Esqueci minha senha</Link>
      </p>
      <p className="login-switch">
        Não tem conta? <Link href="/cadastro">Cadastre-se</Link>
      </p>
    </AuthCard>
  );
}
