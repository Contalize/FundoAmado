"use client";

import { useState, useTransition } from "react";
import { Check, Pencil, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/ActionForm";
import { ConfirmButton } from "@/components/ConfirmButton";
import { chamarAction } from "@/lib/chamar-action";

interface Props {
  nome: string;
  detalhe?: string;
  // Já amarradas ao id no servidor (ex.: renomearCategoria.bind(null, id)).
  renomear: (formData: FormData) => Promise<{ error: string | null }>;
  excluir: () => Promise<{ error: string | null }>;
  // Cadastro que o app usa por dentro (ex.: "Crédito"): sem renomear nem excluir.
  protegida?: boolean;
}

// Uma linha de cadastro: nome, renomear no próprio lugar, excluir com confirmação. O motivo de um
// erro (nome repetido, cadastro em uso) aparece embaixo da linha, não em alerta solto.
export function LinhaCadastro({ nome, detalhe, renomear, excluir, protegida }: Props) {
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (editando) {
    return (
      <ActionForm
        action={async (formData) => {
          const resultado = await renomear(formData);
          if (!resultado.error) setEditando(false);
          return resultado;
        }}
      >
        <div className="cadastro-edicao">
          <input
            name="nome"
            defaultValue={nome}
            required
            maxLength={60}
            className="form-control"
            aria-label={`Novo nome para ${nome}`}
            autoFocus
          />
          <button type="submit" className="row-action-btn pago">
            <Check size={16} aria-hidden /> Salvar
          </button>
          <button type="button" className="row-action-btn" onClick={() => setEditando(false)}>
            Cancelar
          </button>
        </div>
      </ActionForm>
    );
  }

  return (
    <>
      <div className="list-row">
        <div className="list-main">
          <div className="list-title">{nome}</div>
          {detalhe && <div className="list-meta">{detalhe}</div>}
        </div>
        <div className="row-actions-inline">
          <button
            type="button"
            className="row-action-btn"
            aria-label={`Renomear ${nome}`}
            title="Renomear"
            disabled={protegida}
            onClick={() => {
              setErro(null);
              setEditando(true);
            }}
          >
            <Pencil size={16} aria-hidden />
          </button>
          <ConfirmButton
            message={`Excluir “${nome}”?`}
            onConfirm={() =>
              startTransition(async () => {
                const resultado = await chamarAction(excluir);
                setErro(resultado.error);
              })
            }
            className="row-action-btn excluir"
            disabled={pending || protegida}
            label={`Excluir ${nome}`}
          >
            <Trash2 size={16} aria-hidden />
          </ConfirmButton>
        </div>
      </div>
      {erro && (
        <p className="login-error" role="alert">
          {erro}
        </p>
      )}
    </>
  );
}
