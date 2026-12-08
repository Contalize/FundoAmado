"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleCheck, X } from "lucide-react";
import { EVENTO_AVISO, type Aviso } from "@/lib/avisos";

const DURACAO_MS = 7000;

// A área fica sempre no documento (vazia): leitor de tela só anuncia uma região viva que já existia quando o
// texto muda. Um aviso novo substitui o anterior em vez de empilhar.
export function Avisos() {
  const [aviso, setAviso] = useState<Aviso | null>(null);
  // Cada aviso novo remonta o bloco: a entrada (globals.css, .aviso) roda de novo mesmo com o mesmo texto.
  const [vez, setVez] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // O tempo para enquanto o dedo, o mouse ou o foco está no aviso (dá tempo de ler e de tocar no Desfazer) e
  // recomeça do zero quando sai.
  const parar = useCallback(() => clearTimeout(timer.current), []);
  const contar = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAviso(null), DURACAO_MS);
  }, []);

  useEffect(() => {
    const aoAvisar = (e: Event) => {
      setAviso((e as CustomEvent<Aviso>).detail);
      setVez((n) => n + 1);
      contar();
    };
    window.addEventListener(EVENTO_AVISO, aoAvisar);
    return () => {
      window.removeEventListener(EVENTO_AVISO, aoAvisar);
      parar();
    };
  }, [contar, parar]);

  return (
    <div className="aviso-area" role="alert">
      {aviso && (
        <div
          key={vez}
          className={`aviso${aviso.tipo === "ok" ? " ok" : ""}`}
          onPointerEnter={parar}
          onPointerLeave={contar}
          onFocus={parar}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) contar();
          }}
        >
          {aviso.tipo === "ok" && <CircleCheck size={20} className="aviso-ok" aria-hidden />}
          <span>{aviso.mensagem}</span>
          {aviso.acao && (
            <button
              type="button"
              className="aviso-acao"
              onClick={() => {
                aviso.acao?.aoTocar();
                setAviso(null);
              }}
            >
              {aviso.acao.rotulo}
            </button>
          )}
          <button type="button" className="aviso-fechar" aria-label="Fechar aviso" onClick={() => setAviso(null)}>
            <X size={18} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
