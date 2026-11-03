"use client";

import { useActionState, useState } from "react";
import type { ActionResult } from "@/lib/actions";
import { criarFamilia, entrarComConvite } from "./actions";

const initialState: ActionResult = { error: null };

export function OnboardingForm({ nomeSugerido }: { nomeSugerido: string }) {
  const [modo, setModo] = useState<"criar" | "convite">("criar");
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
          {modo === "criar"
            ? "Vamos criar o espaço da sua família no app"
            : "Entre com o código de convite que você recebeu"}
        </div>

        {modo === "criar" ? (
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

        <p className="login-switch">
          {modo === "criar" ? (
            <button type="button" className="login-switch-link" onClick={() => setModo("convite")}>
              Tenho um código de convite
            </button>
          ) : (
            <button type="button" className="login-switch-link" onClick={() => setModo("criar")}>
              Quero criar uma família nova
            </button>
          )}
        </p>
      </div>
    </div>
  );
}
