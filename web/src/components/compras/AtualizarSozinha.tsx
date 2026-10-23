"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const INTERVALO_MS = 15_000;

// A lista é dos dois: o que um marca ou adiciona aparece no celular do outro sem recarregar. Recarrega os
// dados (sem perder o que está digitado) ao voltar para a aba e a cada 15 s enquanto ela está à vista.
// Não atualiza com a pessoa digitando ou com uma folha aberta: a tela não pode mudar debaixo da mão dela.
export function AtualizarSozinha() {
  const router = useRouter();

  useEffect(() => {
    const ocupada = () => {
      const ativo = document.activeElement;
      const digitando = ativo instanceof HTMLInputElement || ativo instanceof HTMLSelectElement || ativo instanceof HTMLTextAreaElement;
      return digitando || document.querySelector("dialog[open]") !== null;
    };
    const atualizar = () => {
      if (document.visibilityState === "visible" && navigator.onLine && !ocupada()) router.refresh();
    };
    const timer = window.setInterval(atualizar, INTERVALO_MS);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, [router]);

  return null;
}
