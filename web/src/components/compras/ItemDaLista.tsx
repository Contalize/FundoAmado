"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { alternarItem, atualizarPrecoQuantidade, excluirItem } from "@/app/(app)/compras/actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { contaDaLinha, tipoDePreco, variacaoPreco } from "@/lib/compras";
import { fmtBRL } from "@/lib/format";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import { tamanhoDe, textoDoTamanho } from "@/lib/produtos";
import type { ItemCompra } from "@/lib/supabase/types";
import { EditarItem } from "./EditarItem";
import { pedirPrecoNaCompra } from "./FolhaDePreco";

// Fricção Zero no Mercado:
// - Marcar checkbox responde em < 50ms (useOptimistic), já usa o último preço do catálogo/histórico e mostra Toast com "Desfazer".
// - Só se o preço mudou na gôndola, um toque no preço abre o campo inline na própria linha com máscara de moeda (R$ 0,00 da direita para a esquerda).
export function ItemDaLista({
  item,
  precoReferencia,
  subtitulo,
}: {
  item: ItemCompra;
  precoReferencia?: number | null;
  subtitulo?: string | null;
}) {
  const [, startTransition] = useTransition();
  const [comprado, setComprado] = useOptimistic(item.comprado_em !== null);
  const [precoOtimista, setPrecoOtimista] = useOptimistic(item.preco ?? null);
  const [removido, setRemovido] = useOptimistic(false);
  const [editandoPreco, setEditandoPreco] = useState(false);
  const [valorMoeda, setValorMoeda] = useState<number>(item.preco ?? 0);

  function alternar() {
    const proximo = !comprado;
    // Na compra, item sem preço pede o preço. Chamado ainda dentro do toque, para o teclado abrir no iPhone.
    const folhaFechada = proximo && precoOtimista == null ? pedirPrecoNaCompra(item) : Promise.resolve();
    startTransition(async () => {
      setComprado(proximo);
      const { error } = await chamarAction(() => alternarItem(item.id, proximo));
      if (error) {
        avisar(error);
      } else {
        // Sem await: a transição não pode ficar presa enquanto a folha de preço está aberta.
        void folhaFechada.then(() =>
          avisar(proximo ? `No carrinho: ${item.nome}` : `Voltou para a lista: ${item.nome}`, {
            rotulo: "Desfazer",
            aoTocar: () => {
              startTransition(async () => {
                const { error } = await chamarAction(() => alternarItem(item.id, !proximo, proximo ? item.situacao : null));
                if (error) avisar(error);
              });
            },
          }),
        );
      }
    });
  }

  function remover() {
    startTransition(async () => {
      setRemovido(true);
      const { error } = await chamarAction(() => excluirItem(item.id));
      if (error) avisar(error);
    });
  }

  function salvarPrecoInline(novoValor: number) {
    setEditandoPreco(false);
    const precoAnterior = item.preco ?? null;
    if (novoValor <= 0 && precoAnterior === null) return;
    if (novoValor === precoAnterior) return;

    const fd = new FormData();
    if (item.quantidade) fd.set("quantidade", item.quantidade);
    fd.set("preco", novoValor > 0 ? novoValor.toFixed(2) : "");

    startTransition(async () => {
      setPrecoOtimista(novoValor > 0 ? novoValor : null);
      const { error } = await chamarAction(() => atualizarPrecoQuantidade(item.id, fd));
      if (error) {
        avisar(error);
      } else {
        avisar(`Preço de ${item.nome}: ${novoValor > 0 ? fmtBRL(novoValor) : "removido"}`, {
          rotulo: "Desfazer",
          aoTocar: () => {
            const fdRevert = new FormData();
            if (item.quantidade) fdRevert.set("quantidade", item.quantidade);
            fdRevert.set("preco", precoAnterior != null ? precoAnterior.toFixed(2) : "");
            startTransition(async () => {
              const { error } = await chamarAction(() => atualizarPrecoQuantidade(item.id, fdRevert));
              if (error) avisar(error);
            });
          },
        });
      }
    });
  }

  if (removido) return null;

  const tipo = tipoDePreco(item.quantidade);
  const embalagem = tamanhoDe(item.pack_size, item.pack_unit, item.pack_count);
  const quantidade =
    tipo === "pacote" && embalagem ? `${item.quantidade ?? "1"} × ${textoDoTamanho(embalagem)}` : item.quantidade;
  // Preço unitário no botão; a conta ("2 × R$ 5,50 = R$ 11,00") por baixo do nome, para não confundir com o total.
  const conta = precoOtimista != null ? contaDaLinha(precoOtimista, item.quantidade) : null;
  const unidade = tipo === "pacote" ? (conta ? "cada" : "") : `por ${tipo}`;
  const variacao = variacaoPreco(precoOtimista, precoReferencia);
  const marca = !comprado && item.situacao ? (item.situacao === "depois" ? "Depois" : "Não tinha") : null;
  const detalhe = [conta ?? quantidade, !conta && precoOtimista != null ? fmtBRL(precoOtimista) : null, item.obs, marca].filter(Boolean).map((d) => `, ${d}`).join("");

  return (
    <li className={`compra-item${comprado ? " feito" : ""}`}>
      <button
        type="button"
        role="checkbox"
        aria-checked={comprado}
        aria-label={`${item.nome}${detalhe}`}
        className="compra-check"
        onClick={alternar}
      >
        <span className="compra-box">{comprado && <Check size={16} strokeWidth={3} aria-hidden />}</span>
      </button>

      {/* O preço recém-digitado na linha já vai na ficha: o Salvar dela não regrava o antigo. */}
      <EditarItem item={{ ...item, preco: precoOtimista }} onRemover={remover}>
        <span className="compra-nome">
          {item.nome}
          {!conta && quantidade && <span className="compra-qtd"> · {quantidade}</span>}
          {marca && <span className="compra-qtd"> · {marca}</span>}
          {variacao?.subiuMuito && (
            <span
              className="compra-qtd"
              title={`Último preço pago: ${fmtBRL(precoReferencia ?? 0)}`}
              style={{ color: "var(--amber)", fontWeight: 700 }}
            >
              {" "}
              · ▲ +{variacao.diffPct}% vs último ({fmtBRL(precoReferencia ?? 0)})
            </span>
          )}
          {variacao?.maisBarato && (
            <span
              className="compra-qtd"
              title={`Último preço pago: ${fmtBRL(precoReferencia ?? 0)}`}
              style={{ color: "var(--casal)", fontWeight: 700 }}
            >
              {" "}
              · ▼ {variacao.diffPct}% ({fmtBRL(precoReferencia ?? 0)})
            </span>
          )}
          {conta && <span className="compra-sub compra-conta">{conta}</span>}
          {item.obs && <span className="compra-sub">{item.obs}</span>}
          {subtitulo && <span className="compra-sub">{subtitulo}</span>}
        </span>
      </EditarItem>

      {editandoPreco ? (
        <input
          type="text"
          inputMode="numeric"
          aria-label={`Preço unitário de ${item.nome} em reais`}
          value={valorMoeda > 0 ? `R$ ${formatarCentavosBRL(valorMoeda)}` : ""}
          placeholder="R$ 0,00"
          autoFocus
          onChange={(e) => setValorMoeda(digitosParaValor(e.target.value))}
          onBlur={() => salvarPrecoInline(valorMoeda)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              salvarPrecoInline(valorMoeda);
            } else if (e.key === "Escape") {
              setEditandoPreco(false);
            }
          }}
          style={{
            width: 112,
            minHeight: 44,
            padding: "2px 8px",
            fontSize: 16,
            fontWeight: 700,
            textAlign: "right",
            borderRadius: 6,
            border: "1px solid var(--casal)",
            background: "var(--card-bg)",
            color: "var(--ink)",
          }}
        />
      ) : (
        <button
          type="button"
          className={`chip compra-preco${precoOtimista == null ? " vazio" : ""}`}
          aria-label={precoOtimista == null ? `Informar o preço de ${item.nome}` : `Alterar preço de ${item.nome}`}
          onClick={() => {
            setValorMoeda(precoOtimista ?? 0);
            setEditandoPreco(true);
          }}
        >
          {precoOtimista == null ? (
            <span>+ preço</span>
          ) : (
            <>
              <span>{fmtBRL(precoOtimista)}</span>
              {unidade && <span className="compra-preco-un">{unidade}</span>}
            </>
          )}
        </button>
      )}
    </li>
  );
}
