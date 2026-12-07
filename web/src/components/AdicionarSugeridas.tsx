"use client";

import { useTransition } from "react";
import { Plus } from "lucide-react";
import { adicionarCategoriasSugeridas } from "@/app/(app)/conta/cadastros-actions";
import { chamarAction } from "@/lib/chamar-action";
import { avisar } from "@/lib/avisos";

// Só aparece quando falta alguma sugerida (a página decide). Depois de adicionar, a página relida já não a mostra.
export function AdicionarSugeridas({ faltam }: { faltam: string[] }) {
  const [pending, startTransition] = useTransition();

  function adicionar() {
    startTransition(async () => {
      const r = await chamarAction(() => adicionarCategoriasSugeridas());
      if (r.error) {
        avisar(r.error);
        return;
      }
      const adicionadas = "adicionadas" in r ? (r.adicionadas ?? []) : [];
      avisar(adicionadas.length ? `Adicionadas em Transporte: ${adicionadas.join(", ")}.` : "Todas as sugeridas já estavam no cadastro.");
    });
  }

  return (
    <div className="card">
      <div className="card-title">Sugeridas para o dia a dia</div>
      <p className="form-hint">Ainda não estão no cadastro de vocês: {faltam.join(", ")}.</p>
      <button type="button" className="btn-submit" disabled={pending} onClick={adicionar}>
        <Plus size={16} aria-hidden /> {pending ? "Adicionando…" : "Adicionar sugeridas"}
      </button>
    </div>
  );
}
