"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { lancarFixosEReceitasSozinhos } from "@/app/(app)/orcamento/actions";

// Aciona o lançamento automático dos fixos (regras em src/lib/fixos.ts). Roda no máximo uma vez por dia por
// aparelho e pessoa; se algo for lançado, atualiza a tela. Não mostra nada: o que entrou aparece no
// Início com a etiqueta "Fixo novo" e o botão Desfazer.
export function FixosSozinhos({ usuarioId }: { usuarioId: string }) {
  const router = useRouter();

  useEffect(() => {
    const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const chave = `fundo:fixos-sozinhos:${usuarioId}`;
    try {
      if (localStorage.getItem(chave) === hoje) return;
    } catch {
      // sem localStorage: roda a cada abertura (a action é idempotente).
    }

    let cancelado = false;
    // Fixos de despesa e receitas fixas (salário) numa chamada só: as actions do Next vão em fila no cliente.
    lancarFixosEReceitasSozinhos()
      .then(({ lancados, ativo, erro }) => {
        if (cancelado) return;
        // Dia concluído só se de fato rodou: com erro, ou com o recurso ainda desligado (antes da 0011), tenta
        // de novo na próxima abertura — assim, aplicada a 0011, o primeiro acesso do dia já lança.
        if (ativo && !erro) {
          try {
            localStorage.setItem(chave, hoje);
          } catch {
            // segue sem lembrar.
          }
        }
        if (lancados > 0) router.refresh();
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [router, usuarioId]);

  return null;
}
