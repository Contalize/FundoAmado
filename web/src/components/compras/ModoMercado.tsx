"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Scale, ShoppingCart, Timer, Users } from "lucide-react";
import { TelaAcesa } from "@/components/compras/TelaAcesa";
import { COMPRA_EXPIRA_MS, tempoDeCompra } from "@/lib/compras";
import { EVENTO_COMPARAR } from "@/lib/embalagem";
import { fmtBRL } from "@/lib/format";
import { EVENTO_DIVIDIR } from "@/lib/racha";

// "Estou no mercado": o início da compra fica só neste aparelho (quem está no mercado é uma pessoa), por lista.
const EVENTO = "compra-em-curso";
const chave = (listaId: string) => `fundo:compra-inicio:${listaId}`;

function ler(listaId: string): number | null {
  try {
    const n = Number(localStorage.getItem(chave(listaId)));
    if (!n || Date.now() - n > COMPRA_EXPIRA_MS) return null;
    return n;
  } catch {
    return null; // navegação privada sem armazenamento: o modo só não liga
  }
}

function gravar(listaId: string, inicio: number | null) {
  try {
    if (inicio) localStorage.setItem(chave(listaId), String(inicio));
    else localStorage.removeItem(chave(listaId));
  } catch {
    // sem armazenamento: segue só nesta tela
  }
  window.dispatchEvent(new Event(EVENTO));
}

function assinar(aoMudar: () => void) {
  window.addEventListener(EVENTO, aoMudar);
  window.addEventListener("storage", aoMudar); // outra aba do mesmo aparelho
  return () => {
    window.removeEventListener(EVENTO, aoMudar);
    window.removeEventListener("storage", aoMudar);
  };
}

function useCompraEmCurso(listaId: string) {
  // No servidor não há aparelho: a compra começa desligada e liga ao hidratar.
  const inicio = useSyncExternalStore(assinar, () => ler(listaId), () => null);
  const comecar = useCallback(() => gravar(listaId, Date.now()), [listaId]);
  const encerrar = useCallback(() => gravar(listaId, null), [listaId]);
  return { inicio, comecar, encerrar };
}

// No topo, ao lado de "Comparar embalagens": some quando a compra já começou (a barra de baixo assume).
export function ComecarCompra({ listaId }: { listaId: string }) {
  const { inicio, comecar } = useCompraEmCurso(listaId);
  if (inicio) return null;
  return (
    <button type="button" className="row-action-btn pago compra-comecar" onClick={comecar}>
      <ShoppingCart size={16} aria-hidden /> Estou no mercado
    </button>
  );
}

interface Props {
  listaId: string;
  noCarrinho: number;
  ativos: number;
  totalCarrinho: number;
  previsto: number;
  semPreco: number;
}

// Barra presa embaixo, acima das abas, enquanto a compra está em curso: tempo, carrinho × previsto e os atalhos de
// gôndola. Passar do previsto é informação, não bronca (Ψ8): texto, sem vermelho.
export function BarraDaCompra({ listaId, noCarrinho, ativos, totalCarrinho, previsto, semPreco }: Props) {
  const { inicio, encerrar } = useCompraEmCurso(listaId);
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!inicio) return;
    const t = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [inicio]);
  if (!inicio) return null;

  const acima = previsto > 0 ? Math.round((totalCarrinho - previsto) * 100) / 100 : 0;
  return (
    <div className="compra-barra" role="region" aria-label="Compra em curso">
      <TelaAcesa ativa />
      <div className="compra-barra-topo">
        <span>
          <Timer size={14} aria-hidden /> {tempoDeCompra(inicio, agora)} · {noCarrinho} de {ativos}{" "}
          {ativos === 1 ? "item" : "itens"}
        </span>
        <button type="button" className="compra-barra-encerrar" onClick={encerrar}>
          Encerrar
        </button>
      </div>
      <div className="compra-barra-linha">
        <p className="compra-barra-valores" aria-live="polite">
          <strong>{fmtBRL(totalCarrinho)}</strong>
          <span>
            {previsto > 0
              ? acima > 0
                ? `${fmtBRL(acima)} acima do previsto`
                : `de ≈ ${fmtBRL(previsto)} previsto`
              : "no carrinho"}
            {previsto > 0 && semPreco > 0 && ` · ${semPreco} sem preço`}
          </span>
        </p>
        <button
          type="button"
          className="compra-barra-btn"
          onClick={() => window.dispatchEvent(new CustomEvent(EVENTO_COMPARAR))}
        >
          <Scale size={18} aria-hidden />
          Comparar
        </button>
        <button
          type="button"
          className="compra-barra-btn"
          onClick={() => window.dispatchEvent(new CustomEvent(EVENTO_DIVIDIR))}
        >
          <Users size={18} aria-hidden />
          Dividir
        </button>
      </div>
    </div>
  );
}
