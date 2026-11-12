"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { QrCode, ShoppingBag, SlidersHorizontal, User, Users, X, Zap } from "lucide-react";
import { finalizarCompraNoMercado, processarCupomAutomatico } from "@/app/(app)/compras/actions";
import { excluirLancamento } from "@/app/(app)/lancamentos/actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { fmtBRL } from "@/lib/format";
import { normalizar } from "@/lib/compras";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import type { Categoria, FormaPagamento, HouseholdMember, ResponsavelTipo } from "@/lib/supabase/types";

interface Props {
  listaId: string;
  nomeLista: string;
  subtotalCarrinho: number;
  categorias: Pick<Categoria, "id" | "nome" | "nivel1">[];
  formasPagamento: Pick<FormaPagamento, "id" | "nome">[];
  members: HouseholdMember[];
  meuMembroId: string;
  categoriaSugeridaId?: string;
}

// Fechamento de Compra Fricção Zero:
// - Smart Defaults: Casal (50/50), pago por mim (toggle 1 toque com inicial do parceiro), categoria Mercado e Pix/Cartão pré-selecionados.
// - Chips clicáveis em vez de <select> escondido.
// - Máscara automática de moeda estilo app de banco (inputMode="numeric", da direita para a esquerda).
// - Cupom Fiscal NFC-e faz tudo sozinho em background com Toast + "Desfazer".
export function FinalizarCompraModal({
  listaId,
  nomeLista,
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
  const [respType, setRespType] = useState<ResponsavelTipo>(members.length > 1 ? "casal" : "member");
  const [pagoPor, setPagoPor] = useState(meuMembroId);
  const [splitPct, setSplitPct] = useState("50");
  const [mostrarDivisaoAvancada, setMostrarDivisaoAvancada] = useState(false);
  const [cupomTexto, setCupomTexto] = useState("");

  function abrir() {
    setErro(null);
    setValorMoeda(subtotalCarrinho);
    if (!categoriaId && catPadrao) setCategoriaId(catPadrao);
    if (!formaPagamentoId && formaPadrao) setFormaPagamentoId(formaPadrao);
    ref.current?.showModal();
  }

  function lancarViaCupomAutomatico() {
    if (!cupomTexto.trim()) return;
    startTransition(async () => {
      const r = await chamarAction(() => processarCupomAutomatico(cupomTexto, listaId));
      if (r.error) {
        setErro(r.error);
      } else {
        ref.current?.close();
        setCupomTexto("");
        const idLanc = "lancamentoId" in r ? r.lancamentoId : undefined;
        const v = "valor" in r ? r.valor : undefined;
        avisar(`Compra finalizada via NFC-e${v ? ` · ${fmtBRL(v)}` : ""}`, {
          rotulo: "Desfazer",
          aoTocar: () => {
            if (!idLanc) return;
            startTransition(async () => {
              await excluirLancamento(idLanc);
            });
          },
        });
      }
    });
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
    dados.set("splitPct", splitPct);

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

        {/* Opção 1: NFC-e Automático em 1 toque */}
        <div
          style={{
            padding: 10,
            borderRadius: 8,
            border: "1px dashed var(--casal)",
            marginBottom: 14,
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
            <QrCode size={14} aria-hidden /> Tem o Cupom Fiscal (NFC-e)? Fazemos tudo sozinho:
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              type="text"
              className="form-control"
              value={cupomTexto}
              onChange={(e) => setCupomTexto(e.target.value)}
              placeholder="Cole a URL do QR Code ou 44 dígitos"
              aria-label="URL ou chave da NFC-e"
              style={{ minHeight: 38, fontSize: 13 }}
            />
            <button
              type="button"
              className="row-action-btn pago"
              disabled={pending || !cupomTexto.trim()}
              onClick={lancarViaCupomAutomatico}
              style={{ minHeight: 38, padding: "0 12px", whiteSpace: "nowrap" }}
            >
              <Zap size={14} aria-hidden /> Automático
            </button>
          </div>
        </div>

        <form onSubmit={salvar}>
          <input type="hidden" name="descricao" value={nomeLista} />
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
              <div className="chips" role="group" aria-label="Quem pagou">
                {members.map((m) => {
                  const nome = m.profiles?.display_name ?? "Parceiro";
                  const inicial = nome.charAt(0).toUpperCase();
                  const ativo = pagoPor === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className="chip"
                      aria-pressed={ativo}
                      onClick={() => setPagoPor(m.id)}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <span
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: "50%",
                          background: ativo ? "var(--teal-dk)" : "var(--card-bd)",
                          color: ativo ? "#fff" : "var(--ink)",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: 11,
                          fontWeight: 800,
                        }}
                      >
                        {inicial}
                      </span>
                      {nome}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Divisão com Progressive Disclosure */}
          <div className="form-group">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="form-label" style={{ marginBottom: 4 }}>
                Divisão
              </span>
              {respType === "casal" && members.length > 1 && (
                <button
                  type="button"
                  onClick={() => setMostrarDivisaoAvancada((v) => !v)}
                  style={{
                    background: "none",
                    border: "none",
                    fontSize: 12,
                    color: "var(--ink-3)",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  <SlidersHorizontal size={12} aria-hidden /> Alterar divisão ({splitPct}/{100 - Number(splitPct)})
                </button>
              )}
            </div>
            <div className="chips" role="group" aria-label="Regra de divisão">
              <button
                type="button"
                className="chip"
                aria-pressed={respType === "casal"}
                onClick={() => setRespType("casal")}
              >
                <Users size={14} aria-hidden /> Casal ({splitPct}/{100 - Number(splitPct)})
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
            {mostrarDivisaoAvancada && respType === "casal" && (
              <div className="chips" style={{ marginTop: 8 }} role="group" aria-label="Proporção do casal">
                {["50", "60", "70", "100"].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    className="chip"
                    aria-pressed={splitPct === pct}
                    onClick={() => setSplitPct(pct)}
                  >
                    {pct}% / {100 - Number(pct)}%
                  </button>
                ))}
              </div>
            )}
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
