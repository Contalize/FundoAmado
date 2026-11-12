"use client";

import { useState } from "react";
import { Mic, MicOff } from "lucide-react";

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

  function alternarVoz() {
    if (typeof window === "undefined") return;
    const w = window as unknown as {
      SpeechRecognition?: new () => ReconhecimentoVoz;
      webkitSpeechRecognition?: new () => ReconhecimentoVoz;
    };
    const Construtor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Construtor) return;

    if (ouvindo) {
      setOuvindo(false);
      return;
    }

    try {
      const rec = new Construtor();
      rec.lang = "pt-BR";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setOuvindo(true);

      rec.onresult = (ev) => {
        const falado = ev.results?.[0]?.[0]?.transcript?.trim() ?? "";
        setOuvindo(false);
        if (falado) onTranscricao(falado);
      };
      rec.onerror = () => setOuvindo(false);
      rec.onend = () => setOuvindo(false);
      rec.start();
    } catch {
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
