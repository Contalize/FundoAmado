"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const INTERVALO_MS = 15_000;

// Sincronização em tempo real do casal (Supabase Realtime + fallback de visibilidade/15s):
// escuta mudanças em `itens_compra`, `pantry_items` (despensa) e `listas_compras`.
// Se chegar evento enquanto a pessoa está digitando ou com modal aberto, agenda `pendente = true`
// e aplica o refresh assim que o foco sair do campo, sem perder a atualização.
export function AtualizarSozinha({ householdId }: { householdId?: string }) {
  const router = useRouter();

  useEffect(() => {
    let pendente = false;

    const ocupada = () => {
      const ativo = document.activeElement;
      const digitando =
        ativo instanceof HTMLInputElement ||
        ativo instanceof HTMLSelectElement ||
        ativo instanceof HTMLTextAreaElement;
      return digitando || document.querySelector("dialog[open]") !== null;
    };

    const atualizar = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) {
        pendente = true;
        return;
      }
      if (ocupada()) {
        pendente = true;
        return;
      }
      pendente = false;
      router.refresh();
    };

    const aoLiberarFoco = () => {
      if (pendente) {
        window.setTimeout(() => {
          if (pendente && !ocupada()) atualizar();
        }, 80);
      }
    };

    const timer = window.setInterval(atualizar, INTERVALO_MS);
    document.addEventListener("visibilitychange", atualizar);
    document.addEventListener("focusout", aoLiberarFoco);
    window.addEventListener("online", atualizar);

    const supabase = householdId ? createClient() : null;
    const filtro = `household_id=eq.${householdId}`;
    const canal = supabase
      ? supabase
          .channel(`compras:${householdId}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "itens_compra", filter: filtro }, atualizar)
          .on("postgres_changes", { event: "*", schema: "public", table: "pantry_items", filter: filtro }, atualizar)
          .on("postgres_changes", { event: "*", schema: "public", table: "listas_compras", filter: filtro }, atualizar)
          .subscribe()
      : null;

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", atualizar);
      document.removeEventListener("focusout", aoLiberarFoco);
      window.removeEventListener("online", atualizar);
      if (canal && supabase) void supabase.removeChannel(canal);
    };
  }, [router, householdId]);

  return null;
}
