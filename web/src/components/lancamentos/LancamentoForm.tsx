"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { Check, ChevronDown, ChevronUp, Clock, SlidersHorizontal, TrendingDown, TrendingUp, User, Users } from "lucide-react";
import type {
  Categoria,
  Conta,
  FormaPagamento,
  HouseholdMember,
  Lancamento,
  Projeto,
  ResponsavelTipo,
  StatusPagamento,
  TipoLancamento,
} from "@/lib/supabase/types";
import { chamarAction } from "@/lib/chamar-action";
import { contaServeResp } from "@/lib/contas";
import { hojeSP, somarDias } from "@/lib/periodo";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import {
  categoriaServeTipo,
  categoriaSugerida,
  gerarParcelas,
  interpretarTextoLivre,
  valorSugerido,
  type SugestoesCategoria,
} from "@/lib/lancamentos";
import type { ActionResult } from "@/lib/actions";
import { CategoriaPicker } from "./CategoriaPicker";
import { Chips } from "./Chips";

export type ProjetoOpcao = Pick<Projeto, "id" | "nome" | "icone" | "resp_type" | "status">;
export type ContaOpcao = Pick<Conta, "id" | "nome" | "resp_type" | "arquivada">;

interface Props {
  categorias: Categoria[];
  formasPagamento: FormaPagamento[];
  projetos: ProjetoOpcao[];
  contas: ContaOpcao[];
  members: HouseholdMember[];
  meuMembroId: string;
  familia: string;
  sugestoesFornecedor: string[];
  sugestoesCategoria: SugestoesCategoria;
  ultimosValores?: Record<string, number>;
  action: (state: ActionResult, formData: FormData) => Promise<ActionResult>;
  lancamento?: Lancamento;
  modelo?: Lancamento;
  inicial?: { descricao: string; categoriaId?: string; valor?: string };
  tipoInicial?: TipoLancamento;
  submitLabel: string;
  titulo: string;
}

const initialState: ActionResult = { error: null };
const PARCELAS_RAPIDAS = [1, 2, 3, 4, 6, 10, 12];

const CHAVE_FORMA_RECENTE = "fundo:forma-pagamento-recente";
const semAssinatura = () => () => {};
function lerFormaRecente(): string {
  try {
    return localStorage.getItem(CHAVE_FORMA_RECENTE) ?? "";
  } catch {
    return "";
  }
}
function guardarFormaRecente(id: string) {
  try {
    localStorage.setItem(CHAVE_FORMA_RECENTE, id);
  } catch {
    // sem localStorage: segue sem lembrar.
  }
}

export function LancamentoForm({
  categorias,
  formasPagamento,
  projetos,
  contas,
  members,
  meuMembroId,
  familia,
  sugestoesFornecedor,
  sugestoesCategoria,
  ultimosValores,
  action,
  lancamento,
  modelo,
  inicial,
  tipoInicial,
  submitLabel,
  titulo,
}: Props) {
  const base = lancamento ?? modelo;
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const [tipo, setTipo] = useState<TipoLancamento>(base?.tipo ?? tipoInicial ?? "Despesa");
  const [respType, setRespType] = useState<ResponsavelTipo>(
    base?.resp_type ?? (tipoInicial !== "Receita" && members.length > 1 ? "casal" : "member"),
  );
  const [splitPct, setSplitPct] = useState<number>(
    lancamento?.split_pct ?? (members.length > 1 ? 50 : 100),
  );
  const [alterarDivisaoAberto, setAlterarDivisaoAberto] = useState(false);

  const formaRecente = useSyncExternalStore(semAssinatura, lerFormaRecente, () => "");
  const formaPadrao = useMemo(() => {
    const pix = formasPagamento.find((f) => f.nome.toLowerCase().includes("pix"));
    return (pix ?? formasPagamento[0])?.id ?? "";
  }, [formasPagamento]);
  const [formaEscolhida, setFormaEscolhida] = useState<string | null>(
    base?.forma_pagamento_id ?? null,
  );
  const formaSugerida =
    !lancamento && formasPagamento.some((f) => f.id === formaRecente)
      ? formaRecente
      : !lancamento
        ? formaPadrao
        : "";
  const formaPagamentoId = formaEscolhida ?? formaSugerida;
  const formaPreSelecionada = formaEscolhida === null && formaSugerida !== "";
  const [statusPagamento, setStatusPagamento] = useState<StatusPagamento>(
    lancamento?.status_pagamento ?? "Pago",
  );

  const valorInicialNum = base ? base.valor : inicial?.valor ? Number(inicial.valor) : 0;
  const [valor, setValor] = useState(
    valorInicialNum > 0 ? valorInicialNum.toFixed(2) : "",
  );
  const [valorDisplay, setValorDisplay] = useState(
    valorInicialNum > 0 ? formatarCentavosBRL(valorInicialNum) : "",
  );
  const [valorTocado, setValorTocado] = useState(valorInicialNum > 0);
  const [valorDoHistorico, setValorDoHistorico] = useState(false);

  const [descricao, setDescricao] = useState(base?.descricao ?? inicial?.descricao ?? "");
  const [data, setData] = useState(lancamento?.data ?? hojeSP());
  const [outroDia, setOutroDia] = useState(false);
  const [dataPagamento, setDataPagamento] = useState(lancamento?.data_pagamento ?? "");
  const [parcelas, setParcelas] = useState(1);

  const categoriasDoTipo = useMemo(
    () => categorias.filter((c) => categoriaServeTipo(c.nivel1, tipo)),
    [categorias, tipo],
  );
  const categoriaPadraoInicial =
    base?.categoria_id ??
    inicial?.categoriaId ??
    sugestoesCategoria.frequentes[base?.tipo ?? tipoInicial ?? "Despesa"]?.[0] ??
    categoriasDoTipo[0]?.id ??
    "";

  const [categoriaId, setCategoriaId] = useState(categoriaPadraoInicial);
  const [projetoEscolhido, setProjetoEscolhido] = useState(base?.projeto_id ?? "");
  const [contaEscolhida, setContaEscolhida] = useState(base?.conta_id ?? "");
  const [pagoPor, setPagoPor] = useState(lancamento ? (lancamento.pago_por ?? "") : meuMembroId);
  const [semCategoria, setSemCategoria] = useState(false);
  const [semForma, setSemForma] = useState(false);
  const [categoriaTocada, setCategoriaTocada] = useState(!!base || !!inicial?.categoriaId);
  const [categoriaDoHistorico, setCategoriaDoHistorico] = useState(false);
  const [detalhesAbertos, setDetalhesAbertos] = useState(!!lancamento);

  const formaSelecionada = formasPagamento.find((f) => f.id === formaPagamentoId);
  const isCredito = (formaSelecionada?.nome ?? "").toLowerCase().includes("crédito");
  const parcelavel = tipo === "Despesa" && isCredito && !lancamento;
  const parcelado = parcelavel && parcelas > 1;

  const total = Number(valor);
  const previa =
    parcelado && total > 0 && data
      ? gerarParcelas(
          total,
          parcelas,
          new Date(`${data}T12:00:00`),
          dataPagamento ? new Date(`${dataPagamento}T12:00:00`) : undefined,
        )
      : null;
  const primeira = previa?.[0];
  const ultima = previa?.[previa.length - 1];

  const categoriaSelecionada = categorias.find((c) => c.id === categoriaId);
  const eu = members.find((m) => m.id === meuMembroId);
  const projetosDoEscopo = projetos.filter(
    (p) => p.resp_type === respType && (p.status === "Ativo" || p.id === lancamento?.projeto_id),
  );
  const projetoId = projetosDoEscopo.some((p) => p.id === projetoEscolhido) ? projetoEscolhido : "";
  const contasDoEscopo = contas.filter(
    (c) => contaServeResp(c, respType) && (!c.arquivada || c.id === lancamento?.conta_id),
  );
  const contaId = contasDoEscopo.some((c) => c.id === contaEscolhida) ? contaEscolhida : "";
  const contaInvisivel = !!lancamento?.conta_id && !contas.some((c) => c.id === lancamento.conta_id);
  const perguntaPagador = tipo === "Despesa" && respType === "casal" && members.length > 1;
  const opcoesPagador = members.map((m) => ({
    id: m.id,
    nome: m.profiles?.display_name ?? "—",
    inicial: (m.profiles?.display_name ?? "M").trim().charAt(0).toUpperCase(),
  }));
  const erro = semCategoria
    ? "Selecione uma categoria."
    : semForma
      ? "Selecione a forma de pagamento."
      : serverError;

  const hoje = hojeSP();
  const ontem = somarDias(hoje, -1);
  const dataLivre = outroDia || (data !== hoje && data !== ontem);

  function atualizarValorMoeda(bruto: string) {
    const num = digitosParaValor(bruto);
    setValorDisplay(formatarCentavosBRL(num));
    setValor(num > 0 ? num.toFixed(2) : "");
    setValorTocado(num > 0);
    setValorDoHistorico(false);
  }

  function escolherTipo(novo: TipoLancamento) {
    setTipo(novo);
    if (categoriaSelecionada && !categoriaServeTipo(categoriaSelecionada.nivel1, novo)) {
      const novaFreq = sugestoesCategoria.frequentes[novo]?.[0] ?? "";
      setCategoriaId(novaFreq);
      setCategoriaDoHistorico(false);
    }
  }

  function escolherCategoria(id: string) {
    setCategoriaId(id);
    setCategoriaTocada(true);
    setCategoriaDoHistorico(false);
    setSemCategoria(false);
  }

  function sugerirPeloHistorico(textoDesc: string) {
    if (!categoriaTocada) {
      const id = categoriaSugerida(sugestoesCategoria.porDescricao, textoDesc);
      if (id && categoriasDoTipo.some((c) => c.id === id)) {
        setCategoriaId(id);
        setCategoriaDoHistorico(true);
        setSemCategoria(false);
      } else {
        const interpretado = interpretarTextoLivre(textoDesc, {
          formas: formasPagamento,
          categorias,
          porDescricao: sugestoesCategoria.porDescricao,
          tipo,
        });
        if (interpretado.categoriaId && categoriasDoTipo.some((c) => c.id === interpretado.categoriaId)) {
          setCategoriaId(interpretado.categoriaId);
          setCategoriaDoHistorico(true);
          setSemCategoria(false);
        }
      }
    }
    if (!valorTocado) {
      const ultimoVal = valorSugerido(ultimosValores, textoDesc);
      if (ultimoVal && ultimoVal > 0) {
        setValor(ultimoVal.toFixed(2));
        setValorDisplay(formatarCentavosBRL(ultimoVal));
        setValorDoHistorico(true);
      }
    }
  }

  return (
    <form
      className="form-estreito"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!categoriaId) {
          setSemCategoria(true);
          return;
        }
        if (!formaPagamentoId) {
          setSemForma(true);
          return;
        }
        if (!lancamento && formaPagamentoId) guardarFormaRecente(formaPagamentoId);
        const formData = new FormData(ev.currentTarget);
        startTransition(async () => {
          const { error } = await chamarAction(() => action(initialState, formData));
          setServerError(error);
          if (error) setDetalhesAbertos(true);
        });
      }}
    >
      <div className="card">
        <h1 className="card-title" style={{ marginTop: 0, marginBottom: 14 }}>
          {titulo}
        </h1>

        <div className="form-group">
          <div className="tipo-grid">
            <button
              type="button"
              className={`tipo-btn ${tipo === "Despesa" ? "active-despesa" : ""}`}
              onClick={() => escolherTipo("Despesa")}
            >
              <TrendingDown size={18} aria-hidden /> Despesa
            </button>
            <button
              type="button"
              className={`tipo-btn ${tipo === "Receita" ? "active-receita" : ""}`}
              onClick={() => escolherTipo("Receita")}
            >
              <TrendingUp size={18} aria-hidden /> Receita
            </button>
          </div>
          <input type="hidden" name="tipo" value={tipo} />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="valor-display">
            Valor (R$)
          </label>
          <input
            id="valor-display"
            type="text"
            inputMode="decimal"
            className="form-control input-value"
            placeholder="0,00"
            value={valorDisplay}
            onChange={(ev) => atualizarValorMoeda(ev.target.value)}
            autoFocus={!lancamento}
            required
          />
          <input type="hidden" name="valor" value={valor} />
          {valorDoHistorico && (
            <p className="form-hint pre-selecionado">Último valor pago nesta descrição sugerido automaticamente.</p>
          )}
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="descricao">
            Descrição
          </label>
          <input
            id="descricao"
            name="descricao"
            type="text"
            className="form-control"
            placeholder="Ex: Mercado, Uber, Luz..."
            value={descricao}
            onChange={(ev) => {
              const txt = ev.target.value;
              setDescricao(txt);
              sugerirPeloHistorico(txt);
            }}
            onBlur={(ev) => sugerirPeloHistorico(ev.target.value)}
            required
            maxLength={180}
          />
        </div>

        <div className="form-group">
          <label className="form-label">Categoria</label>
          <CategoriaPicker
            id="categoria"
            categorias={categoriasDoTipo}
            frequentes={sugestoesCategoria.frequentes[tipo]}
            selecionada={categoriaSelecionada}
            onSelect={escolherCategoria}
          />
          {categoriaDoHistorico && (
            <p className="form-hint pre-selecionado">Sugerida pelo histórico desta descrição.</p>
          )}
          <input type="hidden" name="categoriaId" value={categoriaId} />
        </div>

        {/* Quem pagou: sempre visível em gastos do casal, com 1 toque e inicial do parceiro */}
        {perguntaPagador && (
          <div className="form-group">
            <label className="form-label">Quem pagou?</label>
            <div className="chips" role="group" aria-label="Quem pagou">
              {opcoesPagador.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className="chip"
                  aria-pressed={o.id === pagoPor}
                  onClick={() => setPagoPor(o.id)}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <span
                    aria-hidden
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: "50%",
                      background: o.id === pagoPor ? "var(--brand, #0d9488)" : "var(--line, #cbd5e1)",
                      color: o.id === pagoPor ? "#fff" : "var(--ink, #0f172a)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 11,
                      fontWeight: 800,
                    }}
                  >
                    {o.inicial}
                  </span>
                  {o.nome}
                </button>
              ))}
            </div>
            <input type="hidden" name="pago_por" value={pagoPor} />
          </div>
        )}

        {/* Divisão com Progressive Disclosure ("Alterar"). Com um membro só não há o que escolher; os hidden seguem enviados. */}
        <div className="form-group">
          {members.length > 1 && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span className="form-label" style={{ marginBottom: 0 }}>
              {tipo === "Receita" ? "De quem é" : "Divisão"}:{" "}
              <strong>
                {respType === "casal"
                  ? tipo === "Receita"
                    ? familia
                    : splitPct === 50
                      ? `${familia}, metade cada`
                      : `${familia} (${splitPct}/${100 - splitPct})`
                  : `Só ${eu?.profiles?.display_name ?? "meu"}`}
              </strong>
            </span>
            <button
              type="button"
              className="chip"
              onClick={() => setAlterarDivisaoAberto((v) => !v)}
              style={{ fontSize: 12, padding: "4px 10px" }}
            >
              <SlidersHorizontal size={13} aria-hidden /> {alterarDivisaoAberto ? "Ocultar" : "Alterar"}
            </button>
          </div>
          )}
          {alterarDivisaoAberto && members.length > 1 && (
            <div className="chips" role="group" aria-label="Regra de divisão" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="chip"
                aria-pressed={respType === "casal" && splitPct === 50}
                onClick={() => {
                  setRespType("casal");
                  setSplitPct(50);
                }}
              >
                <Users size={14} aria-hidden /> {tipo === "Receita" ? familia : `${familia}, metade cada`}
              </button>
              {tipo === "Despesa" && (
                <>
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={respType === "casal" && splitPct === 60}
                    onClick={() => {
                      setRespType("casal");
                      setSplitPct(60);
                    }}
                  >
                    Proporcional 60/40
                  </button>
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={respType === "casal" && splitPct === 70}
                    onClick={() => {
                      setRespType("casal");
                      setSplitPct(70);
                    }}
                  >
                    Proporcional 70/30
                  </button>
                </>
              )}
              <button
                type="button"
                className="chip"
                aria-pressed={respType === "member"}
                onClick={() => setRespType("member")}
              >
                <User size={14} aria-hidden /> Só {eu?.profiles?.display_name ?? "Eu"}
              </button>
            </div>
          )}
          <input type="hidden" name="respType" value={respType} />
          {respType === "casal" && <input type="hidden" name="splitPct" value={splitPct} />}
        </div>

        <div className="form-group">
          <label className="form-label">{tipo === "Receita" ? "Forma de recebimento" : "Forma de pagamento"}</label>
          <Chips
            rotulo="Forma de pagamento"
            opcoes={formasPagamento}
            valor={formaPagamentoId}
            onChange={(id) => {
              setFormaEscolhida(id);
              setSemForma(false);
            }}
          />
          <input type="hidden" name="formaPagamentoId" value={formaPagamentoId} />
          {formaPreSelecionada && (
            <p className="form-hint pre-selecionado">Pré-selecionada automaticamente (1 toque para trocar).</p>
          )}
        </div>

        <div className="form-group">
          <label className="form-label">{tipo === "Receita" ? "Data da receita" : "Data do gasto"}</label>
          <div className="chips" role="group" aria-label="Data">
            <button
              type="button"
              className="chip"
              aria-pressed={!dataLivre && data === hoje}
              onClick={() => {
                setData(hoje);
                setOutroDia(false);
              }}
            >
              Hoje
            </button>
            <button
              type="button"
              className="chip"
              aria-pressed={!dataLivre && data === ontem}
              onClick={() => {
                setData(ontem);
                setOutroDia(false);
              }}
            >
              Ontem
            </button>
            <button type="button" className="chip" aria-pressed={dataLivre} onClick={() => setOutroDia(true)}>
              Outro dia
            </button>
          </div>
          {dataLivre && (
            <input
              type="date"
              className="form-control"
              aria-label="Escolher a data"
              value={data}
              onChange={(ev) => setData(ev.target.value)}
              style={{ marginTop: 8 }}
            />
          )}
          <input type="hidden" name="data" value={data} />
        </div>

        <input type="hidden" name="statusPagamento" value={statusPagamento} />
        {!parcelado && (
          <div className="form-group">
            <div className="tipo-grid" role="group" aria-label={tipo === "Receita" ? "Recebimento" : "Pagamento"}>
              <button
                type="button"
                className={`tipo-btn ${statusPagamento === "Pago" ? "active-receita" : ""}`}
                onClick={() => setStatusPagamento("Pago")}
              >
                <Check size={18} aria-hidden /> {tipo === "Receita" ? "Já recebi" : "Já paguei"}
              </button>
              <button
                type="button"
                className={`tipo-btn ${statusPagamento === "A Pagar" ? "active-despesa" : ""}`}
                onClick={() => setStatusPagamento("A Pagar")}
              >
                <Clock size={18} aria-hidden /> {tipo === "Receita" ? "Vou receber" : "Ainda vou pagar"}
              </button>
            </div>
          </div>
        )}

        {contas.length > 0 && !contaInvisivel && (
          <div className="form-group">
            <label className="form-label">
              Conta <span>(opcional)</span>
            </label>
            {contasDoEscopo.length > 0 ? (
              <Chips
                rotulo="Conta"
                opcoes={[{ id: "", nome: "Sem conta" }, ...contasDoEscopo]}
                valor={contaId}
                onChange={setContaEscolhida}
              />
            ) : (
              <p className="form-hint">Nenhuma conta serve a este responsável.</p>
            )}
            <input type="hidden" name="contaId" value={contaId} />
          </div>
        )}

        {parcelavel && (
          <div className="form-group">
            <label className="form-label">Em quantas vezes?</label>
            <Chips
              rotulo="Número de Parcelas"
              opcoes={PARCELAS_RAPIDAS.map((n) => ({
                id: String(n),
                nome: n === 1 ? "À vista" : `${n}x`,
              }))}
              valor={String(parcelas)}
              onChange={(val) => setParcelas(Number(val))}
            />
            <input type="hidden" name="parcelas" value={parcelas} />
            {parcelado && (
              <p className="form-hint" aria-live="polite">
                {primeira && ultima ? (
                  <>
                    <strong>
                      {parcelas}x de {fmtBRL(primeira.valor)}
                    </strong>
                    {ultima.valor !== primeira.valor && ` (última ${fmtBRL(ultima.valor)})`} · total{" "}
                    {fmtBRL(total)}
                    <br />
                    Vence de {fmtDataBR(primeira.dataPagamento)} a {fmtDataBR(ultima.dataPagamento)}
                  </>
                ) : (
                  "O valor acima é o total da compra, dividido nas parcelas."
                )}
              </p>
            )}
          </div>
        )}

        <button
          type="button"
          className="detalhes-toggle"
          aria-expanded={detalhesAbertos}
          aria-controls="lancamento-detalhes"
          onClick={() => setDetalhesAbertos((aberto) => !aberto)}
        >
          <span className="detalhes-titulo">Mais opções (projeto, {tipo === "Receita" ? "origem" : "fornecedor"}, observação)</span>
          {detalhesAbertos ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
        </button>

        <div id="lancamento-detalhes" hidden={!detalhesAbertos}>
          {projetos.length > 0 && projetosDoEscopo.length > 0 && (
            <div className="form-group">
              <label className="form-label">
                Projeto <span>(opcional)</span>
              </label>
              <Chips
                rotulo="Projeto"
                opcoes={[
                  { id: "", nome: "Sem projeto" },
                  ...projetosDoEscopo.map((p) => ({ id: p.id, nome: `${p.icone} ${p.nome}` })),
                ]}
                valor={projetoId}
                onChange={setProjetoEscolhido}
              />
              <input type="hidden" name="projetoId" value={projetoId} />
            </div>
          )}

          {/* Texto livre antigo ("Cartão / banco"): sem leitor em tela alguma, mas a edição o regrava; fica escondido para não apagar. */}
          <input type="hidden" name="conta" defaultValue={base?.conta ?? ""} />

          <div className="form-group">
            <label className="form-label" htmlFor="fornecedor">
              {tipo === "Receita" ? "Origem" : "Fornecedor"} <span>(opcional)</span>
            </label>
            <input
              id="fornecedor"
              name="fornecedor"
              type="text"
              className="form-control"
              defaultValue={base?.fornecedor ?? ""}
              list="sugestoes-fornecedor"
              autoComplete="off"
            />
            <datalist id="sugestoes-fornecedor">
              {sugestoesFornecedor.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="dataPagamento">
              {parcelado
                ? "1ª parcela vence em"
                : tipo === "Receita"
                  ? statusPagamento === "Pago"
                    ? "Recebido em"
                    : "Previsto para"
                  : statusPagamento === "Pago"
                    ? "Pago em"
                    : "Vence em"}{" "}
              <span>(opcional)</span>
            </label>
            <input
              id="dataPagamento"
              name="dataPagamento"
              type="date"
              className="form-control"
              value={dataPagamento}
              onChange={(ev) => setDataPagamento(ev.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="obs">
              Observação <span>(opcional)</span>
            </label>
            <textarea id="obs" name="obs" className="form-control" rows={2} defaultValue={lancamento?.obs ?? ""} />
          </div>
        </div>
      </div>

      <div className="form-actions">
        {erro && (
          <p className="login-error" role="alert">
            {erro}
          </p>
        )}
        <button type="submit" className="btn-submit" disabled={pending}>
          {pending ? "Salvando..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
