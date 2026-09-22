"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Logo } from "@/components/Logo";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthCard } from "@/components/auth/AuthCard";
import { CampoEmail } from "@/components/auth/CampoEmail";
import { MensagemErro } from "@/components/auth/MensagemErro";
import { BotaoEnviar } from "@/components/auth/BotaoEnviar";
import { SENHA_MIN } from "@/lib/senha";
import { cadastrar, type AuthState } from "../actions";

const initial: AuthState = { error: null };

export default function CadastroPage() {
  const [state, formAction] = useActionState(cadastrar, initial);

  if (state.sent) {
    return (
      <AuthCard>
        <div className="login-title">Quase lá!</div>
        <p className="login-subtitle">
          Se o e-mail informado for novo, enviamos um link de confirmação. Abra o e-mail e
          clique no link para ativar sua conta.
        </p>
        <Link href="/login" className="login-switch-link">
          Voltar para o login
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard action={formAction}>
      <div className="login-title">Criar conta</div>
      <div className="login-subtitle">
        <Logo className="logo-mark--sm" />
      </div>

      <CampoEmail />

      <div className="form-group">
        <label className="form-label" htmlFor="password">
          Senha
        </label>
        <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={SENHA_MIN} />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="confirmPassword">
          Confirmar senha
        </label>
        <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" required />
      </div>

      <MensagemErro erro={state.error} />

      <BotaoEnviar label="Criar conta" pendingLabel="Criando..." />

      <p className="login-switch">
        Já tem conta? <Link href="/login">Entrar</Link>
      </p>
    </AuthCard>
  );
}
