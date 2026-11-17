"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { lancarFixosSozinhos } from "@/app/(app)/orcamento/actions";
import { lancarReceitasFixasSozinhas } from "@/app/(app)/orcamento/receitas-fixas-actions";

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
    // Fixos de despesa e receitas fixas (salário) juntos: a pessoa abre o app e tudo do mês já está no lugar.
    Promise.allSettled([lancarFixosSozinhos(), lancarReceitasFixasSozinhas()])
      .then(([resDespesas, resReceitas]) => {
        if (cancelado) return;
        // Uma chamada que falha (rede) não descarta o resultado da outra: conta como erro e o dia não é marcado.
        const despesas = resDespesas.status === "fulfilled" ? resDespesas.value : { lancados: 0, ativo: false, erro: true };
        const receitas = resReceitas.status === "fulfilled" ? resReceitas.value : { lancados: 0, erro: true };
        const ativo = despesas.ativo;
        const erro = despesas.erro || receitas.erro;
        const lancados = despesas.lancados + receitas.lancados;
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
