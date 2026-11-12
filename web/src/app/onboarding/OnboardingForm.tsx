"use client";

import { useActionState, useState } from "react";
import type { ActionResult } from "@/lib/actions";
import { criarFamilia, entrarComConvite } from "./actions";

const initialState: ActionResult = { error: null };

export function OnboardingForm({ nomeSugerido }: { nomeSugerido: string }) {
  // Sem modo inicial de propósito: reduz a chance de quem chega por convite criar uma família por engano. O erro continua
  // sem volta (não há como sair da família e accept_invite recusa quem já tem uma), por isso o aviso no modo "criar".
  const [modo, setModo] = useState<"criar" | "convite" | null>(null);
  const [criarState, criarAction, criarPending] = useActionState(criarFamilia, initialState);
  const [convidarState, convidarAction, convidarPending] = useActionState(
    entrarComConvite,
    initialState,
  );

  return (
    <div className="login-screen">
      <div className="card login-card">
        <h1 className="login-title">Bem-vindo(a)!</h1>
        <div className="login-subtitle">
          {modo === null
            ? "Como você vai entrar na família?"
            : modo === "criar"
              ? "Vamos criar o espaço da sua família no app"
              : "Entre com o código de convite que você recebeu"}
        </div>

        <div className="chips" role="group" aria-label="Como entrar" style={{ justifyContent: "center", marginBottom: 16 }}>
          <button type="button" className="chip" aria-pressed={modo === "criar"} onClick={() => setModo("criar")}>
            Criar família
          </button>
          <button type="button" className="chip" aria-pressed={modo === "convite"} onClick={() => setModo("convite")}>
            Tenho um convite
          </button>
        </div>

        {modo === null ? null : modo === "criar" ? (
          <form action={criarAction}>
            <div className="form-group">
              <label className="form-label" htmlFor="displayName">
                Seu nome
              </label>
              <input
                id="displayName"
                name="displayName"
                type="text"
                className="form-control"
                placeholder="Ex: Afonso"
                defaultValue={nomeSugerido}
                required
                maxLength={60}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="familyName">
                Nome da família
              </label>
              <input
                id="familyName"
                name="familyName"
                type="text"
                className="form-control"
                placeholder="Ex: Afonso & Mariana"
                required
                maxLength={80}
              />
            </div>

            {criarState.error && (
              <p className="login-error" role="alert">
                {criarState.error}
              </p>
            )}

            <p className="form-hint">
              Recebeu um código? Use <strong>Tenho um convite</strong>. Depois de criar, não dá para trocar de família.
            </p>

            <button type="submit" className="btn-submit" disabled={criarPending}>
              {criarPending ? "Criando..." : "Criar minha família"}
            </button>
          </form>
        ) : (
          <form action={convidarAction}>
            <div className="form-group">
              <label className="form-label" htmlFor="displayName2">
                Seu nome
              </label>
              <input
                id="displayName2"
                name="displayName"
                type="text"
                className="form-control"
                placeholder="Ex: Mariana"
                defaultValue={nomeSugerido}
                required
                maxLength={60}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="code">
                Código do convite
              </label>
              <input
                id="code"
                name="code"
                type="text"
                className="form-control"
                placeholder="Ex: A1B2C3D4E5F6"
                required
                maxLength={20}
                style={{ textTransform: "uppercase" }}
              />
            </div>

            {convidarState.error && (
              <p className="login-error" role="alert">
                {convidarState.error}
              </p>
            )}

            <button type="submit" className="btn-submit" disabled={convidarPending}>
              {convidarPending ? "Entrando..." : "Entrar na família"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
