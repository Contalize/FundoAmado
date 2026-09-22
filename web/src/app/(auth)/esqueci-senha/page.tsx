"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AuthCard } from "@/components/auth/AuthCard";
import { CampoEmail } from "@/components/auth/CampoEmail";
import { MensagemErro } from "@/components/auth/MensagemErro";
import { BotaoEnviar } from "@/components/auth/BotaoEnviar";
import { pedirRecuperacao, type AuthState } from "../actions";

const initial: AuthState = { error: null };

export default function EsqueciSenhaPage() {
  const [state, formAction] = useActionState(pedirRecuperacao, initial);

  if (state.sent) {
    return (
      <AuthCard>
        <div className="login-title">Verifique seu e-mail</div>
        <p className="login-subtitle">
          Se esse e-mail tiver uma conta, enviamos um link para redefinir a senha.
        </p>
        <Link href="/login" className="login-switch-link">
          Voltar para o login
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard action={formAction}>
      <div className="login-title">Esqueci minha senha</div>
      <div className="login-subtitle">Informe seu e-mail para receber o link de redefinição</div>

      <CampoEmail />

      <MensagemErro erro={state.error} />

      <BotaoEnviar label="Enviar link" pendingLabel="Enviando..." />

      <p className="login-switch">
        <Link href="/login">Voltar para o login</Link>
      </p>
    </AuthCard>
  );
}
