"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { ShoppingBag, User, Users, X } from "lucide-react";
import { finalizarCompraNoMercado } from "@/app/(app)/compras/actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { fmtBRL } from "@/lib/format";
import { normalizar } from "@/lib/compras";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import { ChipsPagador } from "@/components/lancamentos/ChipsPagador";
import type { Categoria, FormaPagamento, HouseholdMember, ResponsavelTipo } from "@/lib/supabase/types";

interface Props {
  listaId: string;
  nomeLista: string;
  // false = a lista é de algumas pessoas: o gasto nasce "só meu" e sem o nome da lista, que a família não deve ver.
  listaDaFamilia: boolean;
  subtotalCarrinho: number;
  categorias: Pick<Categoria, "id" | "nome" | "nivel1">[];
  formasPagamento: Pick<FormaPagamento, "id" | "nome">[];
  members: HouseholdMember[];
  meuMembroId: string;
  categoriaSugeridaId?: string;
}

// Fechamento de Compra Fricção Zero:
// - Smart Defaults: da família, pago por mim (toggle 1 toque com inicial do parceiro), categoria Mercado e Pix/Cartão pré-selecionados.
// - Chips clicáveis em vez de <select> escondido.
// - Máscara automática de moeda estilo app de banco (inputMode="numeric", da direita para a esquerda).
export function FinalizarCompraModal({
  listaId,
  nomeLista,
  listaDaFamilia,
  subtotalCarrinho,
  categorias,
  formasPagamento,
  members,
  meuMembroId,
  categoriaSugeridaId,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const idBase = useId();
  const [pending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const catPadrao = categoriaSugeridaId ?? categorias[0]?.id ?? "";
  const formaPadrao =
    formasPagamento.find((f) => normalizar(f.nome).includes("pix"))?.id ??
    formasPagamento.find((f) => normalizar(f.nome).includes("credito") || normalizar(f.nome).includes("debito"))?.id ??
    formasPagamento[0]?.id ??
    "";

  const [valorMoeda, setValorMoeda] = useState<number>(subtotalCarrinho);
  const [categoriaId, setCategoriaId] = useState(catPadrao);
  const [formaPagamentoId, setFormaPagamentoId] = useState(formaPadrao);
  const [respType, setRespType] = useState<ResponsavelTipo>(members.length > 1 && listaDaFamilia ? "casal" : "member");
  const [pagoPor, setPagoPor] = useState(meuMembroId);

  function abrir() {
    setErro(null);
    setValorMoeda(subtotalCarrinho);
    if (!categoriaId && catPadrao) setCategoriaId(catPadrao);
    if (!formaPagamentoId && formaPadrao) setFormaPagamentoId(formaPadrao);
    ref.current?.showModal();
  }

  function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (valorMoeda <= 0) {
      setErro("Informe o valor final pago.");
      return;
    }
    const dados = new FormData(e.currentTarget);
    dados.set("valor", valorMoeda.toFixed(2));
    dados.set("categoriaId", categoriaId);
    dados.set("formaPagamentoId", formaPagamentoId);
    dados.set("respType", respType);
    dados.set("pago_por", pagoPor);

    startTransition(async () => {
      const { error } = await chamarAction(() => finalizarCompraNoMercado(listaId, dados));
      setErro(error);
      if (!error) {
        ref.current?.close();
        avisar(`Compra finalizada · ${fmtBRL(valorMoeda)} lançado!`);
      }
    });
  }

  // Mostra até 6 categorias principais em Chips (incluindo sempre a sugerida do mercado)
  const categoriasChips = categorias.slice(0, 6);
  if (categoriaSugeridaId && !categoriasChips.some((c) => c.id === categoriaSugeridaId)) {
    const sug = categorias.find((c) => c.id === categoriaSugeridaId);
    if (sug) categoriasChips[0] = sug;
  }

  return (
    <>
      <button type="button" className="row-action-btn pago" onClick={abrir}>
        <ShoppingBag size={16} aria-hidden /> Finalizar compra
        {subtotalCarrinho > 0 ? ` (${fmtBRL(subtotalCarrinho)})` : ""}
      </button>

      <dialog ref={ref} className="sheet" aria-labelledby={`${idBase}-titulo`}>
        <div className="sheet-head">
          <h2 id={`${idBase}-titulo`}>Finalizar · {nomeLista}</h2>
          <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </div>

        <form onSubmit={salvar}>
          <input type="hidden" name="descricao" value={listaDaFamilia ? nomeLista : "Mercado"} />
          <input type="hidden" name="abastecerDespensa" value="1" />

          {/* Valor com máscara estilo app de banco (inputMode="numeric") */}
          <div className="form-group">
            <label className="form-label" htmlFor={`${idBase}-valor`}>
              Valor final pago
            </label>
            <input
              id={`${idBase}-valor`}
              type="text"
              inputMode="numeric"
              className="form-control"
              value={valorMoeda > 0 ? `R$ ${formatarCentavosBRL(valorMoeda)}` : ""}
              onChange={(e) => setValorMoeda(digitosParaValor(e.target.value))}
              placeholder="R$ 0,00"
              style={{ fontSize: 20, fontWeight: 800, color: "var(--casal)" }}
              required
            />
          </div>

          {/* Quem pagou: Toggle de 1 toque com inicial do parceiro */}
          {members.length > 1 && (
            <div className="form-group">
              <span className="form-label">Quem pagou (1 toque para trocar)</span>
              <ChipsPagador
                opcoes={members.map((m) => ({ id: m.id, nome: m.profiles?.display_name ?? "Parceiro" }))}
                valor={pagoPor}
                onChange={setPagoPor}
              />
            </div>
          )}

          {/* De quem é. A proporção não se pergunta: a Divisão da casa usa a parte combinada de cada um, e o servidor
              grava 50/50 só porque o banco exige o campo em gasto da família. */}
          <div className="form-group">
            <span className="form-label">De quem é</span>
            <div className="chips" role="group" aria-label="De quem é">
              <button
                type="button"
                className="chip"
                aria-pressed={respType === "casal"}
                onClick={() => setRespType("casal")}
              >
                <Users size={14} aria-hidden /> Da família
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={respType === "member"}
                onClick={() => setRespType("member")}
              >
                <User size={14} aria-hidden /> Individual (só meu)
              </button>
            </div>
          </div>

          {/* Forma de Pagamento em Chips */}
          <div className="form-group">
            <span className="form-label">Forma de pagamento</span>
            <div className="chips" role="group" aria-label="Forma de pagamento">
              {formasPagamento.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className="chip"
                  aria-pressed={formaPagamentoId === f.id}
                  onClick={() => setFormaPagamentoId(f.id)}
                >
                  {f.nome}
                </button>
              ))}
            </div>
          </div>

          {/* Categoria em Chips */}
          <div className="form-group">
            <span className="form-label">Categoria</span>
            <div className="chips" role="group" aria-label="Categoria financeira">
              {categoriasChips.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="chip"
                  aria-pressed={categoriaId === c.id}
                  onClick={() => setCategoriaId(c.id)}
                >
                  {c.nome}
                </button>
              ))}
            </div>
          </div>

          {erro && (
            <p className="login-error" role="alert">
              {erro}
            </p>
          )}

          <button type="submit" className="btn-submit" disabled={pending}>
            {pending ? "Finalizando…" : `Confirmar ${valorMoeda > 0 ? fmtBRL(valorMoeda) : ""}`}
          </button>
        </form>
      </dialog>
    </>
  );
}
