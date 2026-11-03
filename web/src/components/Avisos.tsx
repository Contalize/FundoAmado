"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { EVENTO_AVISO } from "@/lib/avisos";

const DURACAO_MS = 7000;

// A área fica sempre no documento (vazia): leitor de tela só anuncia uma região viva que já existia quando o
// texto muda. Um aviso novo substitui o anterior em vez de empilhar.
export function Avisos() {
  const [mensagem, setMensagem] = useState<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const aoAvisar = (e: Event) => {
      clearTimeout(timer);
      setMensagem((e as CustomEvent<string>).detail);
      timer = setTimeout(() => setMensagem(null), DURACAO_MS);
    };
    window.addEventListener(EVENTO_AVISO, aoAvisar);
    return () => {
      window.removeEventListener(EVENTO_AVISO, aoAvisar);
      clearTimeout(timer);
    };
  }, []);

  return (
    <div className="aviso-area" role="alert">
      {mensagem && (
        <div className="aviso">
          <span>{mensagem}</span>
          <button type="button" className="aviso-fechar" aria-label="Fechar aviso" onClick={() => setMensagem(null)}>
            <X size={18} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
