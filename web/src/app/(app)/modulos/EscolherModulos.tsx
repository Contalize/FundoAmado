"use client";

import { useActionState } from "react";
import { MODULOS, type ModuloId } from "@/lib/modulos";
import { ICONE_DO_MODULO } from "@/components/modulos/icones";
import type { ActionResult } from "@/lib/actions";
import { salvarModulos } from "./actions";

const initial: ActionResult = { error: null };

// Depois do primeiro acesso (PrimeiroAcesso.tsx): ligar e desligar módulos, em Mais → Escolher módulos.
export function EscolherModulos({ marcados, voltar }: { marcados: ModuloId[]; voltar: "mais" | "inicio" }) {
  const [state, formAction, pending] = useActionState(salvarModulos, initial);

  return (
    <form action={formAction} onReset={(e) => e.preventDefault()} className="form-estreito">
      <p className="modulos-intro">
        Marque o que aparece no seu menu e no Início. Vale só para você, dá para mudar quando quiser em{" "}
        <strong>Mais</strong>, e ocultar não apaga nada.
      </p>

      <div className="modulos-opcoes">
        {MODULOS.map((m) => {
          const Icone = ICONE_DO_MODULO[m.id];
          return (
            <label key={m.id} className="modulo-opcao">
              <input type="checkbox" name="modulo" value={m.id} defaultChecked={marcados.includes(m.id)} />
              <Icone className="modulo-opcao-icone" size={22} aria-hidden />
              <span>
                <span className="modulo-opcao-nome">{m.label}</span>
                <span className="modulo-opcao-desc">{m.descricao}</span>
              </span>
            </label>
          );
        })}
      </div>

      <input type="hidden" name="voltar" value={voltar} />

      {state.error && (
        <p className="login-error" role="alert">
          {state.error}
        </p>
      )}

      <button type="submit" className="btn-submit" disabled={pending}>
        {pending ? "Salvando..." : "Salvar"}
      </button>
    </form>
  );
}
