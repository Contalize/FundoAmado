"use client";

import { useEffect } from "react";

// Durante a compra a pessoa olha a lista de tempos em tempos, com o carrinho na outra mão: a tela não apaga
// enquanto a página está à vista. O navegador solta a trava quando a aba some; ao voltar, pede de novo. Onde não
// há suporte (Safari < 16.4) ou o aparelho recusa (ex.: bateria baixa), nada muda.
export function TelaAcesa({ ativa }: { ativa: boolean }) {
  useEffect(() => {
    if (!ativa || !("wakeLock" in navigator)) return;
    let trava: WakeLockSentinel | null = null;
    let montado = true;
    const pedir = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const nova = await navigator.wakeLock.request("screen");
        if (montado) trava = nova;
        else void nova.release();
      } catch {
        // recusado: a tela segue o padrão do aparelho
      }
    };
    void pedir();
    document.addEventListener("visibilitychange", pedir);
    return () => {
      montado = false;
      document.removeEventListener("visibilitychange", pedir);
      void trava?.release();
    };
  }, [ativa]);

  return null;
}
