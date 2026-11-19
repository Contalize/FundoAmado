"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { X } from "lucide-react";
import { escolherCotacao } from "@/app/(app)/projetos/actions";
import { chamarAction } from "@/lib/chamar-action";
import { moedaParaNumero } from "@/lib/form";
import { fmtBRL } from "@/lib/format";
import { planoDePagamento, resumoDoPlano } from "@/lib/projetos";
import type { Categoria, FormaPagamento, ProjetoEtapa, ProjetoFornecedor } from "@/lib/supabase/types";

interface Props {
  cotacao: Pick<ProjetoFornecedor, "id" | "item" | "fornecedor" | "valor">;
  categorias: Pick<Categoria, "id" | "nome" | "nivel1">[]; // só as de despesa, na ordem da tela
  formas: Pick<FormaPagamento, "id" | "nome">[];
  etapas: Pick<ProjetoEtapa, "id" | "nome">[];
  categoriaPadrao: string; // "" = nenhuma marcada
  formaPadrao: string;
  hoje: string;
}

// Botão "Escolher": abre uma folha (<dialog> nativo: foco preso, Esc, fundo inerte) que diz como pagar a cotação.
// Padrões do caminho curto (Ψ1): 1 parcela, sem sinal, vencimento hoje. A prévia usa a mesma conta do servidor, que
// refaz o plano ao salvar (o total é sempre o da cotação).
export function EscolherCotacao({ cotacao, categorias, formas, etapas, categoriaPadrao, formaPadrao, hoje }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  const [sinal, setSinal] = useState("");
  const [dataSinal, setDataSinal] = useState(hoje);
  const [parcelas, setParcelas] = useState("1");
  const [primeiroVencimento, setPrimeiroVencimento] = useState(hoje);
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const valorDoSinal = moedaParaNumero(sinal) || 0;
  const plano = planoDePagamento({
    total: cotacao.valor,
    sinal: valorDoSinal,
    dataSinal,
    parcelas: Number(parcelas),
    primeiroVencimento,
  });
  const grupos = [...new Set(categorias.map((c) => c.nivel1))];

  function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    startTransition(async () => {
      const { error } = await chamarAction(() => escolherCotacao(cotacao.id, dados));
      setErro(error);
      if (!error) ref.current?.close();
    });
  }

  return (
    <>
      <button
        type="button"
        className="row-action-btn pago"
        aria-label={`Escolher ${cotacao.fornecedor}`}
        onClick={() => {
          setErro(null);
          ref.current?.showModal();
        }}
      >
        Escolher
      </button>
      <dialog ref={ref} className="sheet" aria-labelledby={titulo}>
        <div className="sheet-head">
          <h2 id={titulo}>Escolher {cotacao.fornecedor}</h2>
          <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </div>
        <p className="list-meta" style={{ margin: 0 }}>
          {cotacao.item} · {fmtBRL(cotacao.valor)}
        </p>
        <form onSubmit={salvar}>
          <div style={{ display: "grid", gridTemplateColumns: "2fr 3fr", gap: 10 }}>
            <div className="form-group">
              <label className="form-label" htmlFor={`${titulo}-sinal`}>
                Sinal em R$ <span>(opcional)</span>
              </label>
              <input
                id={`${titulo}-sinal`}
                name="sinal"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                className="form-control"
                value={sinal}
                onChange={(e) => setSinal(e.target.value)}
                placeholder="0,00"
              />
            </div>
            {/* Sem sinal, a data dele não importa: o campo só aparece quando há valor. */}
            {valorDoSinal > 0 && (
              <div className="form-group">
                <label className="form-label" htmlFor={`${titulo}-data-sinal`}>
                  Data do sinal
                </label>
                <input
                  id={`${titulo}-data-sinal`}
                  name="dataSinal"
                  type="date"
                  required
                  className="form-control"
                  value={dataSinal}
                  onChange={(e) => setDataSinal(e.target.value)}
                />
              </div>
            )}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "2fr 3fr", gap: 10 }}>
            <div className="form-group">
              <label className="form-label" htmlFor={`${titulo}-parcelas`}>
                {valorDoSinal > 0 ? "Parcelas do resto" : "Parcelas"}
              </label>
              <input
                id={`${titulo}-parcelas`}
                name="parcelas"
                type="number"
                min="1"
                max="48"
                step="1"
                inputMode="numeric"
                className="form-control"
                value={parcelas}
                onChange={(e) => setParcelas(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor={`${titulo}-vencimento`}>
                1º vencimento
              </label>
              <input
                id={`${titulo}-vencimento`}
                name="primeiroVencimento"
                type="date"
                className="form-control"
                value={primeiroVencimento}
                onChange={(e) => setPrimeiroVencimento(e.target.value)}
              />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor={`${titulo}-categoria`}>
              Categoria
            </label>
            <select
              id={`${titulo}-categoria`}
              name="categoriaId"
              className="form-control"
              defaultValue={categoriaPadrao}
              required
            >
              <option value="" disabled>
                Escolha…
              </option>
              {grupos.map((g) => (
                <optgroup key={g} label={g}>
                  {categorias
                    .filter((c) => c.nivel1 === g)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nome}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor={`${titulo}-forma`}>
              Forma de pagamento
            </label>
            <select id={`${titulo}-forma`} name="formaId" className="form-control" defaultValue={formaPadrao} required>
              <option value="" disabled>
                Escolha…
              </option>
              {formas.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </div>
          {etapas.length > 0 && (
            <div className="form-group">
              <label className="form-label" htmlFor={`${titulo}-etapa`}>
                Etapa <span>(opcional)</span>
              </label>
              <select id={`${titulo}-etapa`} name="etapaId" className="form-control" defaultValue="">
                <option value="">Sem etapa</option>
                {etapas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nome}
                  </option>
                ))}
              </select>
            </div>
          )}
          {/* A prévia fala o que vai acontecer antes do toque (Ψ12); o que falta preencher aparece no lugar dela. */}
          <p className="form-hint" aria-live="polite">
            {plano.ok ? <strong>{resumoDoPlano(plano.parcelas, valorDoSinal > 0)}</strong> : plano.erro}
          </p>
          <p className="form-hint">
            Os pagamentos entram no Extrato como a pagar; as outras cotações do item ficam recusadas.
          </p>
          {erro && (
            <p className="login-error" role="alert">
              {erro}
            </p>
          )}
          <button type="submit" className="btn-submit" disabled={pending || !plano.ok}>
            Escolher esta cotação
          </button>
        </form>
      </dialog>
    </>
  );
}
