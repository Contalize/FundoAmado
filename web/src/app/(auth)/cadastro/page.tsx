"use client";

import { useActionState } from "react";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthCard } from "@/components/auth/AuthCard";
import { CampoEmail } from "@/components/auth/CampoEmail";
import { MensagemErro } from "@/components/auth/MensagemErro";
import { BotaoEnviar } from "@/components/auth/BotaoEnviar";
import { CamposDeAceite } from "@/components/auth/CamposDeAceite";
import { SENHA_MIN } from "@/lib/senha";
import { cadastrar, type AuthState } from "../actions";

const initial: AuthState = { error: null };

export default function CadastroPage() {
  const [state, formAction] = useActionState(cadastrar, initial);

  if (state.sent) {
    return (
      <AuthCard
        icone={<MailCheck size={24} />}
        titulo="Confirme seu e-mail"
        subtitulo="Se o e-mail informado for novo, enviamos um link de confirmação. Abra o e-mail e toque no link para ativar a conta. Não chegou em alguns minutos? Veja o spam ou lixo eletrônico."
        rodape={<Link href="/login">Voltar para o login</Link>}
      />
    );
  }

  return (
    <AuthCard
      action={formAction}
      titulo="Criar conta"
      subtitulo="Comece a organizar o dinheiro de vocês."
      rodape={
        <>
          Já tem conta? <Link href="/login">Entrar</Link>
        </>
      }
    >
      <div className="form-group">
        <label className="form-label" htmlFor="displayName">
          Seu nome
        </label>
        <input
          id="displayName"
          name="displayName"
          type="text"
          className="form-control"
          autoComplete="given-name"
          required
          maxLength={60}
        />
      </div>

      <CampoEmail />

      <div className="form-group">
        <label className="form-label" htmlFor="password">
          Senha <span>(mínimo {SENHA_MIN} caracteres)</span>
        </label>
        <PasswordInput id="password" name="password" autoComplete="new-password" required minLength={SENHA_MIN} />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor="confirmPassword">
          Confirmar senha
        </label>
        <PasswordInput id="confirmPassword" name="confirmPassword" autoComplete="new-password" required />
      </div>

      <CamposDeAceite />

      <MensagemErro erro={state.error} />

      <BotaoEnviar label="Criar conta" pendingLabel="Criando..." />
    </AuthCard>
  );
}
