"use client";

import { useActionState } from "react";
import { AuthCard } from "@/components/auth/AuthCard";
import { CamposDeAceite } from "@/components/auth/CamposDeAceite";
import { MensagemErro } from "@/components/auth/MensagemErro";
import { BotaoEnviar } from "@/components/auth/BotaoEnviar";
import type { ActionResult } from "@/lib/actions";
import { sair } from "@/lib/sessao";
import { aceitarTermos } from "./actions";

const initial: ActionResult = { error: null };

export function AceitarTermosForm({ atualizacao }: { atualizacao: boolean }) {
  const [state, formAction] = useActionState(aceitarTermos, initial);

  return (
    <AuthCard action={formAction}>
      <h1 className="login-title">{atualizacao ? "Os termos mudaram" : "Antes de continuar"}</h1>
      <p className="login-subtitle">
        {atualizacao
          ? "Atualizamos os Termos de Uso e a Política de Privacidade. Leia e aceite para seguir usando o app."
          : "Leia e aceite os Termos de Uso e a Política de Privacidade para usar o app."}
      </p>

      <CamposDeAceite />

      <MensagemErro erro={state.error} />

      <BotaoEnviar label="Aceitar e continuar" pendingLabel="Registrando..." />

      {/* Sem aceitar não há como usar o app: a saída fica à vista (formNoValidate: sair não exige as caixas). */}
      <p className="login-switch">
        <button type="submit" formAction={sair} formNoValidate className="login-switch-link">
          Não aceito, sair
        </button>
      </p>
    </AuthCard>
  );
}
