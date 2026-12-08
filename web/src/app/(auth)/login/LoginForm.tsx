"use client";

import { useActionState } from "react";
import Link from "next/link";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthCard } from "@/components/auth/AuthCard";
import { CampoEmail } from "@/components/auth/CampoEmail";
import { MensagemErro } from "@/components/auth/MensagemErro";
import { BotaoEnviar } from "@/components/auth/BotaoEnviar";
import { entrar, type AuthState } from "../actions";

// Só a confirmação de cadastro cai aqui (link de senha que falha vai para /esqueci-senha). O caso comum é o link
// já usado: a conta está confirmada e basta entrar.
const LINK_INVALIDO =
  "Esse link já foi usado ou expirou. Se você já confirmou o e-mail, é só entrar com sua senha.";

// linkInvalido: /auth/confirm manda pra cá com ?erro=link-invalido quando o token falha.
// aviso: o link de cadastro confirmou o e-mail, ou a senha foi redefinida, sem deixar sessão aberta (login CSRF; ver
// /auth/confirm e redefinirSenha); falta só entrar com a senha.
const AVISOS = {
  confirmado: "E-mail confirmado! Agora entre com sua senha.",
  "senha-trocada": "Senha alterada! Agora entre com a sua nova senha.",
};

export function LoginForm({
  linkInvalido,
  aviso,
}: {
  linkInvalido: boolean;
  aviso: keyof typeof AVISOS | null;
}) {
  const initial: AuthState = { error: linkInvalido ? LINK_INVALIDO : null };
  const [state, formAction] = useActionState(entrar, initial);

  return (
    <AuthCard
      action={formAction}
      titulo="Que bom te ver de novo"
      subtitulo="O dinheiro de vocês, em um lugar só."
      rodape={
        <>
          Novo aqui? <Link href="/cadastro">Criar conta</Link> · <Link href="/">Conheça o app</Link>
        </>
      }
    >
      {aviso && !state.error && (
        <p className="login-ok" role="status">
          {AVISOS[aviso]}
        </p>
      )}

      <CampoEmail />

      <div className="form-group">
        <label className="form-label" htmlFor="password">
          Senha
        </label>
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
        {/* Depois do campo, não no rótulo: a ordem do Tab segue e-mail → senha → link → Entrar. */}
        <Link href="/esqueci-senha" className="entrada-esqueci">
          Esqueci minha senha
        </Link>
      </div>

      <MensagemErro erro={state.error} />

      <BotaoEnviar label="Entrar" pendingLabel="Entrando..." />
    </AuthCard>
  );
}
