"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { ShoppingCart, X } from "lucide-react";
import { adicionarItemNatural, biparNoCarrinho } from "@/app/(app)/compras/actions";
import { chamarAction } from "@/lib/chamar-action";
import { avisar } from "@/lib/avisos";
import { quantidadeDoBipe } from "@/lib/compras";
import { lerNumero } from "@/lib/embalagem";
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
