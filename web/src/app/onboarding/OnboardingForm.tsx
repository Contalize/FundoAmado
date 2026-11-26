"use client";

import { useActionState, useState } from "react";
import type { ActionResult } from "@/lib/actions";
import { criarFamilia, entrarComConvite } from "./actions";

const initialState: ActionResult = { error: null };

export function OnboardingForm({ nomeSugerido }: { nomeSugerido: string }) {
  // Sem modo inicial de propósito: reduz a chance de quem chega por convite criar um espaço por engano. O erro continua
  // sem volta (não há como sair do espaço e accept_invite recusa quem já tem um), por isso o aviso ao criar.
  // "solo" e "dupla" gravam a mesma coisa (um espaço); só mudam o que se pergunta: sozinho, o espaço leva o seu nome.
  const [modo, setModo] = useState<"solo" | "dupla" | "convite" | null>(null);
  const [criarState, criarAction, criarPending] = useActionState(criarFamilia, initialState);
  const [convidarState, convidarAction, convidarPending] = useActionState(
    entrarComConvite,
    initialState,
  );

  return (
    <div className="login-screen">
      <div className="card login-card">
        <h1 className="login-title">Boas-vindas!</h1>
        <div className="login-subtitle">
          {modo === null
            ? "Como você quer começar?"
            : modo === "solo"
              ? "Vamos criar o seu espaço no app"
              : modo === "dupla"
                ? "Vamos criar o espaço de vocês no app"
                : "Entre com o código de convite que você recebeu"}
        </div>

        <div className="chips" role="group" aria-label="Como começar" style={{ justifyContent: "center", marginBottom: 16 }}>
          <button type="button" className="chip" aria-pressed={modo === "convite"} onClick={() => setModo("convite")}>
            Tenho um convite
          </button>
          <button type="button" className="chip" aria-pressed={modo === "solo"} onClick={() => setModo("solo")}>
            Só eu
          </button>
          <button type="button" className="chip" aria-pressed={modo === "dupla"} onClick={() => setModo("dupla")}>
            Eu e outra pessoa
          </button>
        </div>

        {modo === null ? null : modo !== "convite" ? (
          <form key="criar" action={criarAction} onReset={(e) => e.preventDefault()}>
            {modo === "solo" && <input type="hidden" name="solo" value="1" />}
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

            {modo === "dupla" && (
              <div className="form-group">
                <label className="form-label" htmlFor="familyName">
                  Nome do espaço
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
            )}

            {criarState.error && (
              <p className="login-error" role="alert">
                {criarState.error}
              </p>
            )}

            <p className="form-hint">
              {modo === "solo" ? "Dá para convidar alguém depois, quando quiser. " : ""}
              Depois de criar, não dá para trocar de espaço. Se alguém te mandou um código, volte e escolha{" "}
              <strong>Tenho um convite</strong>.
            </p>

            <button type="submit" className="btn-submit" disabled={criarPending}>
              {criarPending ? "Criando..." : modo === "solo" ? "Criar meu espaço" : "Criar o espaço de vocês"}
            </button>
          </form>
        ) : (
          <form key="convite" action={convidarAction} onReset={(e) => e.preventDefault()}>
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
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                style={{ textTransform: "uppercase" }}
              />
            </div>

            {convidarState.error && (
              <p className="login-error" role="alert">
                {convidarState.error}
              </p>
            )}

            <button type="submit" className="btn-submit" disabled={convidarPending}>
              {convidarPending ? "Entrando..." : "Entrar no espaço"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
