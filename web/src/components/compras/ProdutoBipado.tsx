"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Scale, ShoppingCart, X } from "lucide-react";
import { adicionarItemNatural, biparNoCarrinho } from "@/app/(app)/compras/actions";
import { chamarAction } from "@/lib/chamar-action";
import { avisar } from "@/lib/avisos";
import { quantidadeDoBipe } from "@/lib/compras";
import {
  BASE_DO_EIXO,
  compararComUltima,
  EVENTO_COMPARAR,
  fmtPct,
  lerNumero,
  UNIDADES,
  type DetalheComparar,
  type UnidadeEmbalagem,
} from "@/lib/embalagem";
import { fmtBRL } from "@/lib/format";
import { textoDoHistorico, type PrecoPago, type Produto } from "@/lib/produtos";

export interface Bipado {
  ean: string;
  produto: Produto | null;
  historico: PrecoPago[];
}

// Depois do bipe: confirma o nome (na 1ª vez, dá o nome) e o preço pago. "No carrinho" é o uso no mercado: o preço vai
// para o item e para o histórico do produto. "Só na lista" é o bipe em casa, da embalagem que acabou.
export function ProdutoBipado({
  listaId,
  bipado,
  onFechar,
  onProximo,
}: {
  listaId: string;
  bipado: Bipado;
  onFechar: () => void;
  onProximo: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { ean, produto, historico } = bipado;
  const ultimo = produto?.ultimoPreco ?? historico[0]?.preco ?? null;
  const textoHistorico = textoDoHistorico(historico);
  // Preço começa vazio: o último vem como dica e botão, para não gravar preço velho sem querer.
  const [preco, setPreco] = useState("");
  const [qtd, setQtd] = useState("1");
  const precoNum = lerNumero(preco);
  // Tamanho da UNIDADE (400 g). Já conhecido (catálogo ou última compra): vem preenchido e recolhido; senão, aberto e opcional.
  const sugerido = produto?.embalagem ?? historico.find((h) => h.embalagem)?.embalagem ?? null;
  const [tam, setTam] = useState(sugerido ? String(sugerido.tamanho).replace(".", ",") : "");
  const [un, setUn] = useState<UnidadeEmbalagem>(sugerido?.unidade ?? "g");
  const [editandoTam, setEditandoTam] = useState(!sugerido);
  const tamNum = lerNumero(tam);
  // Compara com a última compra que tem tamanho (o preço dela também é o da unidade). Sem tamanho dos dois lados, nada.
  const anterior = historico.find((h) => h.embalagem);
  const vs =
    precoNum !== null && tamNum !== null && anterior?.embalagem
      ? compararComUltima(
          { preco: precoNum, tamanho: tamNum, unidade: un },
          { preco: anterior.preco, tamanho: anterior.embalagem.tamanho, unidade: anterior.embalagem.unidade },
        )
      : null;
  const qtdNum = quantidadeDoBipe(qtd);
  const qtdOk = qtdNum !== "invalida";
  const multiplo = typeof qtdNum === "number" ? qtdNum : 1;

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  function noCarrinho(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    fd.set("ean", ean);
    const nome = String(fd.get("nome") ?? "").trim();
    if (!qtdOk) return setErro("Quantidade inválida: use um número inteiro de 1 a 99.");
    setErro(null);
    startTransition(async () => {
      const r = await chamarAction(() => biparNoCarrinho(listaId, fd));
      if (r.error) return setErro(r.error);
      ref.current?.close();
      const valor = precoNum !== null ? ` · ${multiplo > 1 ? `${multiplo} × ` : ""}${fmtBRL(precoNum)}` : "";
      avisar(`${nome} no carrinho${valor}`, { rotulo: "Bipar o próximo", aoTocar: onProximo });
    });
  }

  function soNaLista(form: HTMLFormElement | null) {
    if (!form || pending || !form.reportValidity()) return;
    const nome = String(new FormData(form).get("nome") ?? "").trim();
    setErro(null);
    startTransition(async () => {
      const r = await chamarAction(() => adicionarItemNatural(listaId, nome, ean));
      if (r.error) return setErro(r.error);
      ref.current?.close();
      avisar(`Na lista: ${nome}`);
    });
  }

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={`bipado-${ean}`}
      onClose={onFechar}
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) ref.current?.close();
      }}
    >
      <div className="sheet-head">
        <h2 id={`bipado-${ean}`}>{produto ? produto.nome : "Produto novo"}</h2>
        <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
          <X size={20} aria-hidden />
        </button>
      </div>
      <form onSubmit={noCarrinho}>
        <div className="form-group">
          <label className="form-label" htmlFor={`bipado-nome-${ean}`}>
            Nome
          </label>
          <input
            id={`bipado-nome-${ean}`}
            name="nome"
            className="form-control"
            defaultValue={produto?.nome ?? ""}
            required
            maxLength={80}
            autoComplete="off"
            autoFocus={!produto}
            placeholder="Ex.: Leite integral 1L"
          />
          {!produto && <p className="form-hint">Código {ean} ainda não conhecido: na próxima vez o app já reconhece.</p>}
          {produto?.sugerido && (
            <p className="form-hint">Nome sugerido pelo Open Food Facts. Confira e ajuste se precisar.</p>
          )}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`bipado-qtd-${ean}`}>
            Quantidade
          </label>
          <div className="chips" role="group" aria-label="Quantidade">
            {["1", "2", "3"].map((n) => (
              <button key={n} type="button" className="chip" aria-pressed={qtd === n} onClick={() => setQtd(n)}>
                {n}
              </button>
            ))}
            <input
              id={`bipado-qtd-${ean}`}
              name="qtd"
              className="form-control"
              inputMode="numeric"
              autoComplete="off"
              value={qtd}
              onChange={(e) => setQtd(e.target.value)}
              aria-label="Outra quantidade"
              aria-invalid={!qtdOk}
              style={{ width: 72, minHeight: 44 }}
            />
          </div>
          {!qtdOk && <p className="form-hint">Use um número inteiro de 1 a 99.</p>}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`bipado-preco-${ean}`}>
            Preço da unidade (R$)
          </label>
          <input
            id={`bipado-preco-${ean}`}
            name="preco"
            className="form-control"
            inputMode="decimal"
            autoComplete="off"
            autoFocus={!!produto}
            value={preco}
            onChange={(e) => setPreco(e.target.value)}
            placeholder="0,00"
            pattern="^\d{1,6}([.,]\d{1,2})?$"
            title="Só o número, ex.: 5,90"
          />
          {precoNum !== null && multiplo > 1 && (
            <p className="form-hint">
              {multiplo} × {fmtBRL(precoNum)} = {fmtBRL(Math.round(precoNum * multiplo * 100) / 100)}
            </p>
          )}
          <p className="form-hint">{textoHistorico ?? "Primeira vez: o preço de hoje começa o histórico deste produto."}</p>
          {ultimo !== null && preco === "" && (
            <button type="button" className="chip" onClick={() => setPreco(ultimo.toFixed(2).replace(".", ","))}>
              Mesmo preço: {fmtBRL(ultimo)}
            </button>
          )}
        </div>
        <div className="form-group">
          <input type="hidden" name="tam" value={tam} />
          <input type="hidden" name="un" value={tamNum !== null ? un : ""} />
          {!editandoTam && tamNum !== null ? (
            <p className="form-hint" style={{ margin: 0 }}>
              Embalagem: {tam} {un}{" "}
              <button type="button" className="chip" onClick={() => setEditandoTam(true)}>
                Alterar
              </button>
            </p>
          ) : (
            <>
              <label className="form-label" htmlFor={`bipado-tam-${ean}`}>
                Tamanho da embalagem (opcional)
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  id={`bipado-tam-${ean}`}
                  className="form-control"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Ex.: 400"
                  value={tam}
                  onChange={(e) => setTam(e.target.value)}
                  aria-invalid={tam.trim() !== "" && tamNum === null}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <select
                  className="form-control"
                  aria-label="Unidade do tamanho"
                  value={un}
                  onChange={(e) => setUn(e.target.value as UnidadeEmbalagem)}
                  style={{ width: 84 }}
                >
                  {UNIDADES.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              {tam.trim() !== "" && tamNum === null && <p className="form-hint">Use só o número, ex.: 400 ou 1,5.</p>}
            </>
          )}
          <div aria-live="polite">
            {vs && (
              <p className="form-hint" style={{ fontWeight: 600 }}>
                {fmtBRL(vs.atual.valor)} / {BASE_DO_EIXO[vs.atual.eixo]}
                {vs.tipo === "igual"
                  ? ` · igual à última compra (${fmtBRL(vs.ultima.valor)})`
                  : ` · ${fmtPct(vs.pct)} ${vs.tipo === "menor" ? "mais barato" : "mais caro"} que a última compra (${fmtBRL(vs.ultima.valor)})`}
              </p>
            )}
          </div>
          {precoNum !== null && tamNum !== null && (
            <button
              type="button"
              className="chip"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent<DetalheComparar>(EVENTO_COMPARAR, { detail: { tamanho: tam, unidade: un, preco } }),
                )
              }
            >
              <Scale size={14} aria-hidden /> Comparar com outra embalagem
            </button>
          )}
        </div>
        {erro && (
          <p className="login-error" role="alert">
            {erro}
          </p>
        )}
        <button type="submit" className="btn-submit" disabled={pending}>
          <ShoppingCart size={18} aria-hidden /> No carrinho
        </button>
        <button
          type="button"
          className="row-action-btn"
          style={{ width: "100%", marginTop: 8 }}
          disabled={pending}
          onClick={(ev) => soNaLista(ev.currentTarget.form)}
        >
          Só pôr na lista (vou comprar depois)
        </button>
      </form>
    </dialog>
  );
}
