"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { Scale, ShoppingBag, ShoppingCart, Timer, Users } from "lucide-react";
import { TelaAcesa } from "@/components/compras/TelaAcesa";
import { COMPRA_EXPIRA_MS, tempoDeCompra } from "@/lib/compras";
import { EVENTO_COMPARAR } from "@/lib/embalagem";
import { fmtBRL } from "@/lib/format";
import { EVENTO_DIVIDIR } from "@/lib/racha";

// "Estou no mercado": o início da compra fica só neste aparelho (quem está no mercado é uma pessoa), por lista.
const EVENTO = "compra-em-curso";
const chave = (listaId: string) => `fundo:compra-inicio:${listaId}`;

// A barra da compra abre a folha do Finalizar.
export const EVENTO_FINALIZAR = "finalizar-compra";

export function lerInicioDaCompra(listaId: string): number | null {
  try {
    const n = Number(localStorage.getItem(chave(listaId)));
    if (!n || Date.now() - n > COMPRA_EXPIRA_MS) return null;
    return n;
  } catch {
    return null; // navegação privada sem armazenamento: o modo só não liga
  }
}

// Também chamada pelo Finalizar: compra fechada, compra encerrada.
export function encerrarCompra(listaId: string) {
  gravar(listaId, null);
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
  const inicio = useSyncExternalStore(assinar, () => lerInicioDaCompra(listaId), () => null);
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
  nomeLista: string;
  noCarrinho: number;
  ativos: number;
  totalCarrinho: number;
  previsto: number;
  semPreco: number;
  orcamento: number; // o da lista (0 = sem)
  children: ReactNode;
}

const emCentavos = (n: number) => Math.round(n * 100) / 100;

// A tela do Mercado. Com a compra em curso vira modo foco: `data-mercado` esconde o que é de planejar (CSS),
// o resumo fica preso no alto e as ações de gôndola, embaixo. Passar do orçamento é informação, não bronca (Ψ8).
export function TelaDaCompra({ listaId, nomeLista, noCarrinho, ativos, totalCarrinho, previsto, semPreco, orcamento, children }: Props) {
  const { inicio, encerrar } = useCompraEmCurso(listaId);
  const [agora, setAgora] = useState(() => Date.now());
  const [altura, setAltura] = useState(0);
  const topo = useRef<HTMLDivElement>(null);
  const emCompra = !!inicio && ativos > 0;
  useEffect(() => {
    if (!inicio) return;
    // O relógio anda a cada 30 s e acerta na hora quando a pessoa volta ao app (o intervalo para em segundo plano).
    const tique = () => setAgora(Date.now());
    const t = setInterval(tique, 30_000);
    const t0 = setTimeout(tique, 0);
    document.addEventListener("visibilitychange", tique);
    return () => {
      clearInterval(t);
      clearTimeout(t0);
      document.removeEventListener("visibilitychange", tique);
    };
  }, [inicio]);
  // Lista sem nada a comprar (tudo fechado ou removido): a compra acabou e não volta com o tempo antigo.
  useEffect(() => {
    if (inicio && ativos === 0) encerrar();
  }, [inicio, ativos, encerrar]);
  // Os cabeçalhos de seção param logo abaixo do resumo, qualquer que seja a altura dele.
  useEffect(() => {
    const el = topo.current;
    if (!el) return;
    const olho = new ResizeObserver(() => setAltura(el.offsetHeight));
    olho.observe(el);
    return () => olho.disconnect();
  }, [emCompra]);

  const falta = emCentavos(Math.max(0, previsto - totalCarrinho));
  const acima = orcamento > 0 ? emCentavos(totalCarrinho - orcamento) : 0;

  return (
    <div
      className="compra-pagina"
      data-mercado={emCompra ? "" : undefined}
      style={{ "--topo-compra": `${altura}px` } as CSSProperties}
    >
      {emCompra && (
        <div className="compra-topo" ref={topo} role="region" aria-label="Compra em curso">
          <TelaAcesa ativa />
          <div className="compra-topo-linha">
            <span>
              <strong>{nomeLista}</strong> · <Timer size={14} aria-hidden /> {tempoDeCompra(inicio, agora)}
            </span>
            <button type="button" className="compra-barra-encerrar" onClick={encerrar}>
              Sair
            </button>
          </div>
          <div className="compra-topo-linha" aria-live="polite">
            <p className="compra-topo-total">
              <strong>{fmtBRL(totalCarrinho)}</strong> no carrinho
            </p>
            <span>
              {noCarrinho} de {ativos} {ativos === 1 ? "item" : "itens"}
            </span>
          </div>
          {(falta > 0 || semPreco > 0) && (
            <p className="compra-topo-info">
              {[falta > 0 && `faltam ≈ ${fmtBRL(falta)}`, semPreco > 0 && `${semPreco} sem preço`].filter(Boolean).join(" · ")}
            </p>
          )}
          {acima > 0 && (
            <p className="compra-topo-info acima">
              {fmtBRL(acima)} acima do orçamento desta lista ({fmtBRL(orcamento)}).
            </p>
          )}
        </div>
      )}

      {children}

      {emCompra && (
        <div className="compra-barra" role="toolbar" aria-label="Ações da compra">
          <button type="button" className="compra-barra-btn" onClick={() => window.dispatchEvent(new CustomEvent(EVENTO_COMPARAR))}>
            <Scale size={18} aria-hidden />
            Comparar
          </button>
          <button type="button" className="compra-barra-btn" onClick={() => window.dispatchEvent(new CustomEvent(EVENTO_DIVIDIR))}>
            <Users size={18} aria-hidden />
            Dividir
          </button>
          <button
            type="button"
            className="btn-submit compra-barra-finalizar"
            disabled={noCarrinho === 0}
            onClick={() => window.dispatchEvent(new CustomEvent(EVENTO_FINALIZAR))}
          >
            <ShoppingBag size={18} aria-hidden /> Finalizar
          </button>
        </div>
      )}
    </div>
  );
}
