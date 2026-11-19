"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { avisar } from "@/lib/avisos";

interface Props {
  onTranscricao: (texto: string) => void;
  rotulo?: string;
}

interface ReconhecimentoVoz {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: { 0?: { 0?: { transcript?: string } } } }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

// Captura de voz nativa (Web Speech API, pt-BR): zero digitação para ditar "2 leites 5,90" ou "Padaria 45,90 pix".
export function BotaoMicrofone({ onTranscricao, rotulo = "Falar comando por voz" }: Props) {
  const [ouvindo, setOuvindo] = useState(false);
  const recRef = useRef<ReconhecimentoVoz | null>(null);

  useEffect(() => () => recRef.current?.stop(), []);

  function alternarVoz() {
    if (typeof window === "undefined") return;
    const w = window as unknown as {
      SpeechRecognition?: new () => ReconhecimentoVoz;
      webkitSpeechRecognition?: new () => ReconhecimentoVoz;
    };
    const Construtor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Construtor) {
      avisar("Seu navegador não suporta comando por voz.");
      return;
    }

    if (ouvindo) {
      recRef.current?.stop();
      recRef.current = null;
      setOuvindo(false);
      return;
    }

    try {
      const rec = new Construtor();
      recRef.current = rec;
      rec.lang = "pt-BR";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setOuvindo(true);

      rec.onresult = (ev) => {
        const falado = ev.results?.[0]?.[0]?.transcript?.trim() ?? "";
        recRef.current = null;
        setOuvindo(false);
        if (falado) onTranscricao(falado);
      };
      rec.onerror = () => {
        recRef.current = null;
        setOuvindo(false);
      };
      rec.onend = () => {
        recRef.current = null;
        setOuvindo(false);
      };
      rec.start();
    } catch {
      recRef.current = null;
      setOuvindo(false);
    }
  }

  return (
    <button
      type="button"
      className="compra-add-btn"
      aria-label={ouvindo ? "Parar gravação de voz" : rotulo}
      title={ouvindo ? "Ouvindo... toque para parar" : rotulo}
      onClick={alternarVoz}
      style={{
        background: ouvindo ? "var(--red)" : "var(--card-bg)",
        color: ouvindo ? "#fff" : "var(--ink)",
        border: "1px solid var(--card-bd)",
      }}
    >
      {ouvindo ? <MicOff size={18} aria-hidden /> : <Mic size={18} aria-hidden />}
    </button>
  );
}
