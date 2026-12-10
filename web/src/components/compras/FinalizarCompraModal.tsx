"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { ShoppingBag, User, Users, X } from "lucide-react";
import { desfazerCompra, finalizarCompraNoMercado } from "@/app/(app)/compras/actions";
import { dadosParaLancar, type DadosParaLancar } from "@/app/(app)/lancamentos/rapido-actions";
import { CamposPagamento, usePagamento } from "@/components/compras/PagamentoDaCompra";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { fmtBRL } from "@/lib/format";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import { ChipsPagador } from "@/components/lancamentos/ChipsPagador";
import type { Categoria, HouseholdMember, ResponsavelTipo } from "@/lib/supabase/types";

interface Props {
  listaId: string;
  nomeLista: string;
  // false = a lista é de algumas pessoas: o gasto nasce "só meu" e sem o nome da lista, que a família não deve ver.
  listaDaFamilia: boolean;
  subtotalCarrinho: number;
  // Ids no carrinho agora; o modal guarda os de quando abriu.
  noCarrinho: string[];
  categorias: Pick<Categoria, "id" | "nome" | "nivel1">[];
  members: HouseholdMember[];
  meuMembroId: string;
  categoriaSugeridaId?: string;
}

// Fechamento de Compra Fricção Zero:
// - Smart Defaults: da família, pago por mim (toggle 1 toque com inicial do parceiro), categoria Mercado e a forma, a
//   conta ou o cartão da última vez.
// - Chips clicáveis em vez de <select> escondido.
// - Máscara automática de moeda estilo app de banco (inputMode="numeric", da direita para a esquerda).
export function FinalizarCompraModal({
  listaId,
  nomeLista,
  listaDaFamilia,
  subtotalCarrinho,
  noCarrinho,
  categorias,
  members,
  meuMembroId,
  categoriaSugeridaId,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const idBase = useId();
  const [pending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const catPadrao = categoriaSugeridaId ?? categorias[0]?.id ?? "";
  const [valorMoeda, setValorMoeda] = useState<number>(subtotalCarrinho);
  const [categoriaId, setCategoriaId] = useState(catPadrao);
  const [respType, setRespType] = useState<ResponsavelTipo>(members.length > 1 && listaDaFamilia ? "casal" : "member");
  const [pagoPor, setPagoPor] = useState(meuMembroId);
  const [itens, setItens] = useState<string[]>([]);
  const [dados, setDados] = useState<DadosParaLancar | null>(null);
  const pagamento = usePagamento(dados, respType);

  function abrir() {
    setErro(null);
    setValorMoeda(subtotalCarrinho);
    if (!categoriaId && catPadrao) setCategoriaId(catPadrao);
    setItens(noCarrinho);
    ref.current?.showModal();
    // Formas, contas e cartões: relidos a cada abertura.
    void chamarAction(() => dadosParaLancar()).then((r) => {
      if (r.error || !("dados" in r) || !r.dados) setErro(r.error ?? "Não foi possível carregar as formas de pagamento.");
      else setDados(r.dados);
    });
  }

  function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (valorMoeda <= 0) {
      setErro("Informe o valor final pago.");
      return;
    }
    if (pagamento.falta) {
      setErro(pagamento.falta);
      return;
    }
    const dados = new FormData(e.currentTarget);
    pagamento.preencher(dados);
    for (const id of itens) dados.append("item", id);
    dados.set("valor", valorMoeda.toFixed(2));
    dados.set("categoriaId", categoriaId);
    dados.set("respType", respType);
    dados.set("pago_por", pagoPor);

    startTransition(async () => {
      const r = await chamarAction(() => finalizarCompraNoMercado(listaId, dados));
      const id = "lancamentoId" in r ? r.lancamentoId : undefined;
      if (!id) {
        setErro(r.error);
        return;
      }
      ref.current?.close();
      avisar(r.error ?? `Compra finalizada · ${fmtBRL(valorMoeda)} lançado!`, {
        rotulo: "Desfazer",
        aoTocar: () => {
          startTransition(async () => {
            const { error } = await chamarAction(() => desfazerCompra(id));
            if (error) avisar(error);
          });
        },
      }, r.error ? undefined : "ok");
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

          <CamposPagamento p={pagamento} />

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

          <button type="submit" className="btn-submit" disabled={pending || !dados}>
            {pending ? "Finalizando…" : `Confirmar ${valorMoeda > 0 ? fmtBRL(valorMoeda) : ""}`}
          </button>
        </form>
      </dialog>
    </>
  );
}
