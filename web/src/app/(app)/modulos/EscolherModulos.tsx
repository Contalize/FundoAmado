"use client";

import { useActionState } from "react";
import { MODULOS, type ModuloId } from "@/lib/modulos";
import { ICONE_DO_MODULO } from "@/components/modulos/icones";
import type { ActionResult } from "@/lib/actions";
import { sair } from "@/lib/sessao";
import { salvarModulos } from "./actions";

const initial: ActionResult = { error: null };

export function EscolherModulos({
  marcados,
  primeiraVez,
  voltar,
}: {
  marcados: ModuloId[];
  primeiraVez: boolean;
  voltar: "mais" | "inicio";
}) {
  const [state, formAction, pending] = useActionState(salvarModulos, initial);

  return (
    <form action={formAction} className="form-estreito">
      <p className="modulos-intro">
        {primeiraVez
          ? "Além das finanças (Início, Extrato e lançamentos), marque o que você quer ver no menu."
          : "Marque o que aparece no seu menu e no Início."}{" "}
        Vale só para você, dá para mudar quando quiser em <strong>Mais</strong>, e ocultar não apaga nada.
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
        {pending ? "Salvando..." : primeiraVez ? "Começar" : "Salvar"}
      </button>

      {/* Na primeira vez o proxy traz toda página para cá (até /conta e /login): se salvar falhar, sair é a saída. */}
      {primeiraVez && (
        <p className="login-switch">
          <button type="submit" formAction={sair} className="login-switch-link">
            Sair
          </button>
        </p>
      )}
    </form>
  );
}
