"use client";

import { useActionState } from "react";
import Link from "next/link";
import { MailCheck } from "lucide-react";
import { AuthCard } from "@/components/auth/AuthCard";
import { CampoEmail } from "@/components/auth/CampoEmail";
import { MensagemErro } from "@/components/auth/MensagemErro";
import { BotaoEnviar } from "@/components/auth/BotaoEnviar";
import { pedirRecuperacao, type AuthState } from "../actions";

const LINK_INVALIDO =
  "Esse link de senha já foi usado, expirou ou foi aberto em outro aparelho. Peça outro aqui, use o e-mail mais recente e abra o link no mesmo aparelho e navegador em que fez o pedido.";

// linkInvalido: /auth/confirm manda pra cá com ?erro=link-invalido quando o link de senha falha.
export function EsqueciSenhaForm({ linkInvalido }: { linkInvalido: boolean }) {
  const initial: AuthState = { error: linkInvalido ? LINK_INVALIDO : null };
  const [state, formAction] = useActionState(pedirRecuperacao, initial);

  if (state.sent) {
    return (
      <AuthCard
        icone={<MailCheck size={24} />}
        titulo="Verifique seu e-mail"
        subtitulo="Se esse e-mail tiver uma conta, enviamos um link para criar uma senha nova. Ele vale por pouco tempo e só uma vez: se pedir de novo, use o e-mail mais recente. Não chegou em alguns minutos? Veja o spam ou lixo eletrônico."
        rodape={<Link href="/login">Voltar para o login</Link>}
      />
    );
  }

  return (
    <AuthCard
      action={formAction}
      titulo="Esqueceu a senha?"
      subtitulo="Informe o e-mail da conta e enviamos um link para criar uma nova."
      rodape={
        <>
          Lembrou? <Link href="/login">Voltar para o login</Link>
        </>
      }
    >
      <CampoEmail />

      <MensagemErro erro={state.error} />

      <BotaoEnviar label="Enviar link" pendingLabel="Enviando..." />
    </AuthCard>
  );
}
