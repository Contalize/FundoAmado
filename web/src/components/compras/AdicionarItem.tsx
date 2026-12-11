"use client";

import { useOptimistic, useRef, useState, useTransition, type ClipboardEvent, type FormEvent } from "react";
import { Barcode, Plus } from "lucide-react";
import { adicionarItemNatural, excluirItem } from "@/app/(app)/compras/actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { separarItens, type ItemAcabando, type ItemDeHistorico } from "@/lib/compras";
import type { ItemParaSugerir } from "@/lib/produtos";
import { BarcodeScannerModal } from "./BarcodeScannerModal";
import { ProdutoBipado, type Bipado } from "./ProdutoBipado";
import { BotaoMicrofone } from "@/components/BotaoMicrofone";

interface Props {
  listaId: string;
  acabando: ItemAcabando[];
  frequentes: ItemDeHistorico[];
  recolherSugestoes: boolean;
  itensDaLista: ItemParaSugerir[];
}

// Quick Add em linha única: "2 Leite Integral 5,90", "3kg Frango" ou "leite, pão, ovos".
// Extrai quantidade, unidade, preço e seção automaticamente, sem abrir modal, e exibe Toast com Desfazer.
export function AdicionarItem({ listaId, acabando, frequentes, recolherSugestoes, itensDaLista }: Props) {
  const [erro, setErro] = useState<string | null>(null);
  const [adicionados, setAdicionados] = useState<string[]>([]);
  const [scannerAberto, setScannerAberto] = useState(false);
  const [bipado, setBipado] = useState<Bipado | null>(null);
  const [enviando, marcarEnviando] = useOptimistic<string[], string[]>([], (atual, nomes) => [...atual, ...nomes]);
  const [, startTransition] = useTransition();
  const campo = useRef<HTMLInputElement>(null);

  function enviarNatural(entrada: string) {
    const partes = separarItens(entrada);
    if (partes.length === 0) return;
    startTransition(async () => {
      marcarEnviando(partes);
      const r = await chamarAction(() => adicionarItemNatural(listaId, entrada));
      setErro(r.error);
      if (!r.error && "ids" in r && r.ids && r.ids.length > 0) {
        const idsCriados = r.ids;
        const rotulo = r.nomes?.join(", ") ?? partes.join(", ");
        avisar(`Adicionado: ${rotulo}`, {
          rotulo: "Desfazer",
          aoTocar: () => {
            startTransition(async () => {
              const rs = await Promise.all(idsCriados.map((id: string) => chamarAction(() => excluirItem(id))));
              const falha = rs.find((r) => r.error);
              if (falha?.error) avisar(falha.error);
            });
          },
        });
      }
    });
  }

  function aoEnviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const texto = String(new FormData(form).get("nome") ?? "").trim();
    if (separarItens(texto).length === 0) return;
    enviarNatural(texto);
    form.reset();
    campo.current?.focus();
  }

  function aoColar(e: ClipboardEvent<HTMLInputElement>) {
    const colado = e.clipboardData.getData("text");
    if (!colado.includes("\n")) return;
    e.preventDefault();
    const el = e.currentTarget;
    const fim = el.selectionEnd ?? el.value.length;
    el.setRangeText(separarItens(colado).join(", "), el.selectionStart ?? fim, fim, "end");
  }

  function adicionarFrequente(item: ItemDeHistorico) {
    setAdicionados((atual) => [...atual, item.nome]);
    enviarNatural(item.nome);
  }

  const faltando = acabando.filter((a) => !adicionados.includes(a.nome));
  const sugestoes = frequentes.filter((f) => !adicionados.includes(f.nome));
  const blocos = (
    <>
      {faltando.length > 0 && (
        <div className="compra-frequentes">
          <span className="compra-frequentes-titulo">Pode estar acabando (1 toque)</span>
          <div className="chips" role="group" aria-label="Itens que podem estar acabando">
            {faltando.map((a) => (
              <button
                key={a.nome}
                type="button"
                className="chip"
                title={`Costuma ser comprado a cada ${a.intervalo} dias`}
                aria-label={`Adicionar ${a.nome}: comprado há ${a.diasDesde} ${a.diasDesde === 1 ? "dia" : "dias"}, costuma ser a cada ${a.intervalo}`}
                onClick={() => adicionarFrequente(a)}
              >
                <Plus size={14} aria-hidden /> {a.nome} <span className="compra-chip-meta">há {a.diasDesde} dias</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {sugestoes.length > 0 && (
        <div className="compra-frequentes">
          <span className="compra-frequentes-titulo">Costumam ir na lista (1 toque)</span>
          <div className="chips" role="group" aria-label="Itens frequentes">
            {sugestoes.map((f) => (
              <button key={f.nome} type="button" className="chip" onClick={() => adicionarFrequente(f)}>
                <Plus size={14} aria-hidden /> {f.nome}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
  const totalSugestoes = faltando.length + sugestoes.length;

  return (
    <div className="card compra-add">
      <form onSubmit={aoEnviar}>
        <div className="compra-add-linha">
          <input
            ref={campo}
            name="nome"
            className="form-control"
            placeholder="Ex.: 2 Leite Integral 5,90 ou 3kg Frango"
            aria-label="Adicionar item com quantidade e preço opcional"
            maxLength={2000}
            autoComplete="off"
            enterKeyHint="done"
            onPaste={aoColar}
            required
          />
          <BotaoMicrofone
            rotulo="Falar item para a lista (ex.: 2 leites 5,90)"
            onTranscricao={(falado) => enviarNatural(falado)}
          />
          <button
            type="button"
            className="compra-add-btn"
            aria-label="Bipar código de barras do produto"
            title="Bipar produto (EAN)"
            onClick={() => setScannerAberto(true)}
            style={{ background: "var(--card-bg)", color: "var(--ink)", border: "1px solid var(--card-bd)" }}
          >
            <Barcode size={20} aria-hidden />
          </button>
          <button type="submit" className="compra-add-btn" aria-label="Adicionar à lista">
            <Plus size={22} aria-hidden />
          </button>
        </div>
      </form>

      <BarcodeScannerModal
        aberto={scannerAberto}
        onFechar={() => setScannerAberto(false)}
        onProduto={(resultado) => {
          setScannerAberto(false);
          setBipado(resultado);
        }}
      />
      {bipado && (
        <ProdutoBipado
          key={bipado.ean}
          listaId={listaId}
          bipado={bipado}
          itensDaLista={itensDaLista}
          onFechar={() => setBipado(null)}
          onProximo={() => setScannerAberto(true)}
        />
      )}

      {enviando.length > 0 && <p className="list-meta">Adicionando {enviando.join(", ")}…</p>}

      {erro && (
        <p className="login-error" role="alert">
          {erro}
        </p>
      )}

      {totalSugestoes > 0 &&
        (recolherSugestoes ? (
          <details className="compra-mais">
            <summary>Sugestões rápidas ({totalSugestoes})</summary>
            {blocos}
          </details>
        ) : (
          blocos
        ))}
    </div>
  );
}
