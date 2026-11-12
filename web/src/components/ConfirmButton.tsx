"use client";

import { useId, useRef, type ReactNode } from "react";

interface Props {
  message: string;
  onConfirm: () => void;
  className?: string;
  disabled?: boolean;
  // Nome do botão quando o texto some (ex.: só ícone no desktop); também vira dica do mouse.
  label?: string;
  // Ação que não apaga nada (ex.: marcar como pago): o "Confirmar" não fica vermelho.
  neutro?: boolean;
  children: ReactNode;
}

// Botão que pede confirmação num <dialog> nativo (foco preso, Esc, fundo inerte).
export function ConfirmButton({
  message,
  onConfirm,
  className = "row-action-btn",
  disabled,
  label,
  neutro,
  children,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  function abrir() {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.returnValue = ""; // persiste entre aberturas; Esc fecha sem valor
    dialog.showModal();
  }

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={disabled}
        aria-label={label}
        title={label}
        onClick={abrir}
      >
        {children}
      </button>
      <dialog
        ref={ref}
        className="confirm-dialog"
        role="alertdialog"
        aria-labelledby={id}
        onClose={(ev) => {
          if (ev.currentTarget.returnValue === "ok") onConfirm();
        }}
      >
        <p id={id}>{message}</p>
        <div className="confirm-actions">
          {/* Cancelar primeiro: showModal() foca o 1º elemento, então o padrão é o seguro. */}
          <button type="button" className="row-action-btn" onClick={() => ref.current?.close("cancel")}>
            Cancelar
          </button>
          <button
            type="button"
            className={neutro ? "row-action-btn pago" : "row-action-btn excluir"}
            onClick={() => ref.current?.close("ok")}
          >
            Confirmar
          </button>
        </div>
      </dialog>
    </>
  );
}
