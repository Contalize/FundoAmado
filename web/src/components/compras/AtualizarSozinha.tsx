"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Só quando o Realtime não está no ar (caiu, não conectou ou sem família): com ele, os eventos bastam.
const INTERVALO_SEM_REALTIME_MS = 90_000;
// Uma rajada de eventos (marcar vários itens, o cupom baixando a lista) vira um refresh só.
const ESPERA_MS = 1_000;

// Sincronização em tempo real do casal (Supabase Realtime; ao voltar para a tela, ao voltar a conexão e, sem
// Realtime, a cada 90 s): escuta mudanças em `itens_compra`, `pantry_items` (despensa) e `listas_compras`.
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

    let espera: number | undefined;
    const atualizarEmBreve = () => {
      window.clearTimeout(espera);
      espera = window.setTimeout(atualizar, ESPERA_MS);
    };

    let timer: number | undefined;
    const ligarIntervalo = () => {
      if (timer === undefined) timer = window.setInterval(atualizar, INTERVALO_SEM_REALTIME_MS);
    };
    const desligarIntervalo = () => {
      window.clearInterval(timer);
      timer = undefined;
    };

    document.addEventListener("visibilitychange", atualizar);
    document.addEventListener("focusout", aoLiberarFoco);
    window.addEventListener("online", atualizar);

    let cancelado = false;
    let removerCanal: (() => void) | undefined;
    if (!householdId) ligarIntervalo();
    else {
      // O client do Supabase entra no JS só quando o Mercado abre, não no pacote da tela.
      import("@/lib/supabase/client")
        .then(({ createClient }) => {
          if (cancelado) return;
          const supabase = createClient();
          const filtro = `household_id=eq.${householdId}`;
          const canal = supabase
            .channel(`compras:${householdId}`)
            .on("postgres_changes", { event: "*", schema: "public", table: "itens_compra", filter: filtro }, atualizarEmBreve)
            .on("postgres_changes", { event: "*", schema: "public", table: "pantry_items", filter: filtro }, atualizarEmBreve)
            .on("postgres_changes", { event: "*", schema: "public", table: "listas_compras", filter: filtro }, atualizarEmBreve)
            .subscribe((status) => {
              if (cancelado) return;
              if (status === "SUBSCRIBED") desligarIntervalo();
              else ligarIntervalo();
            });
          removerCanal = () => void supabase.removeChannel(canal);
        })
        .catch(ligarIntervalo);
    }

    return () => {
      cancelado = true;
      desligarIntervalo();
      window.clearTimeout(espera);
      document.removeEventListener("visibilitychange", atualizar);
      document.removeEventListener("focusout", aoLiberarFoco);
      window.removeEventListener("online", atualizar);
      removerCanal?.();
    };
  }, [router, householdId]);

  return null;
}
