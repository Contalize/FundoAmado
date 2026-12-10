"use client";

import { useState, useTransition, type FormEvent } from "react";
import { anexarCupom, desfazerCompra, processarCupomAutomatico, type CupomLido } from "@/app/(app)/compras/actions";
import { excluirLancamento } from "@/app/(app)/lancamentos/actions";
import type { DadosParaLancar } from "@/app/(app)/lancamentos/rapido-actions";
import { CamposPagamento, usePagamento } from "@/components/compras/PagamentoDaCompra";
import { ChipsPagador } from "@/components/lancamentos/ChipsPagador";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { fmtBRL, fmtDataBR } from "@/lib/format";

// 2º passo do cupom: nada é gravado antes daqui. Se já há um gasto parecido (a compra fechada à mão), pergunta primeiro;
// depois, a forma de pagamento e se o carrinho da lista recebe baixa (sem resposta, não lança).
export function ConfirmarCupom({
  texto,
  cupom,
  dados,
  onFeito,
}: {
  texto: string;
  cupom: CupomLido;
  dados: DadosParaLancar | null;
  onFeito: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [outraCompra, setOutraCompra] = useState(false);
  const [baixar, setBaixar] = useState<boolean | null>(cupom.lista ? (cupom.valorDoCarrinho ? true : null) : false);
  const [pagoPor, setPagoPor] = useState(cupom.meuMembroId);
  const pagamento = usePagamento(dados, cupom.membros.length > 1 ? "casal" : "member");

  function anexar(id: string) {
    startTransition(async () => {
      const { error } = await chamarAction(() => anexarCupom(texto, id));
      if (error) return setErro(error);
      onFeito();
      avisar("Cupom anexado ao gasto que já existia.", undefined, "ok");
    });
  }

  function lancar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (baixar === null) return setErro("Diga se é para dar baixa na lista.");
    if (pagamento.falta) return setErro(pagamento.falta);
    const fd = new FormData();
    pagamento.preencher(fd);
    fd.set("pago_por", pagoPor);
    if (outraCompra) fd.set("outraCompra", "1");
    if (baixar && cupom.lista) {
      fd.set("listaId", cupom.lista.id);
      for (const id of cupom.lista.itens) fd.append("item", id);
    }
    startTransition(async () => {
      const r = await chamarAction(() => processarCupomAutomatico(texto, fd));
      const id = "lancamentoId" in r ? r.lancamentoId : undefined;
      if (!id) return setErro(r.error);
      const baixou = "baixouLista" in r && r.baixouLista;
      onFeito();
      avisar(r.error ?? `NFC-e lançada · ${fmtBRL("valor" in r && r.valor ? r.valor : cupom.valor)}`, {
        rotulo: "Desfazer",
        aoTocar: () => {
          startTransition(async () => {
            const { error } = await chamarAction(() => (baixou ? desfazerCompra(id) : excluirLancamento(id)));
            if (error) avisar(error);
          });
        },
      }, r.error ? undefined : "ok");
    });
  }

  const aviso = erro && (
    <p className="login-error" role="alert">
      {erro}
    </p>
  );

  const parecido = cupom.parecido;
  if (parecido && !outraCompra) {
    return (
      <div style={{ marginTop: 12 }}>
        <p>
          Cupom de <strong>{fmtBRL(cupom.valor)}</strong>. Já existe um gasto parecido: {parecido.descricao},{" "}
          {fmtBRL(parecido.valor)}, em {fmtDataBR(parecido.data)}. É a mesma compra?
        </p>
        <div className="row-actions">
          <button
            type="button"
            className="row-action-btn pago"
            disabled={pending}
            // O gasto do extrato já está contado: nada a gravar.
            onClick={() => (parecido.importado ? onFeito() : anexar(parecido.id))}
          >
            {parecido.importado ? "Sim, já está lançado" : "Sim, anexar a este"}
          </button>
          <button type="button" className="row-action-btn" disabled={pending} onClick={() => setOutraCompra(true)}>
            Não, é outra compra
          </button>
        </div>
        {aviso}
      </div>
    );
  }

  return (
    <form onSubmit={lancar} style={{ marginTop: 12 }}>
      <p>
        Cupom de <strong>{fmtBRL(cupom.valor)}</strong>
      </p>
      {cupom.lista && (
        <div className="form-group">
          <span className="form-label">
            Dar baixa no carrinho de {cupom.lista.nome} ({cupom.lista.itens.length}{" "}
            {cupom.lista.itens.length === 1 ? "item" : "itens"})?
          </span>
          <div className="chips" role="group" aria-label="Dar baixa na lista">
            <button type="button" className="chip" aria-pressed={baixar === true} onClick={() => setBaixar(true)}>
              Sim, é esta compra
            </button>
            {!cupom.valorDoCarrinho && (
              <button type="button" className="chip" aria-pressed={baixar === false} onClick={() => setBaixar(false)}>
                Não, só lançar
              </button>
            )}
          </div>
          {cupom.valorDoCarrinho && <p className="form-hint">A nota não traz o total: o valor é o do carrinho.</p>}
        </div>
      )}
      {cupom.membros.length > 1 && (
        <div className="form-group">
          <span className="form-label">Quem pagou</span>
          <ChipsPagador opcoes={cupom.membros} valor={pagoPor} onChange={setPagoPor} />
        </div>
      )}
      <CamposPagamento p={pagamento} />
      {aviso}
      <button type="submit" className="btn-submit" disabled={pending || !dados}>
        {pending ? "Lançando…" : `Lançar ${fmtBRL(cupom.valor)}`}
      </button>
    </form>
  );
}
