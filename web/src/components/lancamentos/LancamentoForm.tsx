"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { Check, ChevronDown, ChevronUp, Clock, TrendingDown, TrendingUp, User, Users } from "lucide-react";
import type {
  Cartao,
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
  ehCredito,
  type SugestoesCategoria,
} from "@/lib/lancamentos";
import type { ActionResult } from "@/lib/actions";
import { faturasPossiveis, vencimentosDasParcelas } from "@/lib/cartoes";
import { CategoriaPicker } from "./CategoriaPicker";
import { ChipsPagador } from "./ChipsPagador";
import { Chips } from "./Chips";
import { projetosDoPeriodo } from "@/lib/projetos";

// data_inicio só existe depois da 0036: sem ela, nenhum projeto é sugerido pelo período.
export type ProjetoOpcao = Pick<Projeto, "id" | "nome" | "icone" | "resp_type" | "resp_member_id" | "status" | "data_limite"> &
  Partial<Pick<Projeto, "data_inicio">>;
export type ContaOpcao = Pick<Conta, "id" | "nome" | "resp_type" | "arquivada">;
export type CartaoOpcao = Pick<Cartao, "id" | "nome" | "dia_fechamento" | "dia_vencimento" | "resp_type" | "arquivado">;

interface Props {
  categorias: Categoria[];
  formasPagamento: FormaPagamento[];
  projetos: ProjetoOpcao[];
  contas: ContaOpcao[];
  cartoes: CartaoOpcao[];
  members: HouseholdMember[];
  meuMembroId: string;
  familia: string;
  sugestoesFornecedor: string[];
  sugestoesCategoria: SugestoesCategoria;
  ultimosValores?: Record<string, number>;
  action: (state: ActionResult, formData: FormData) => Promise<ActionResult>;
  lancamento?: Lancamento;
  modelo?: Lancamento;
  inicial?: {
    descricao: string;
    categoriaId?: string;
    valor?: string;
    escopo?: ResponsavelTipo;
    fornecedor?: string;
    projetoId?: string;
    data?: string;
  };
  tipoInicial?: TipoLancamento;
  statusInicial?: StatusPagamento;
  submitLabel: string;
  titulo: string;
}

const initialState: ActionResult = { error: null };
const PARCELAS_RAPIDAS = [1, 2, 3, 4, 6, 10, 12];

const CHAVE_FORMA_RECENTE = "fundo:forma-pagamento-recente";
// Forma de pagamento da última compra: a mesma lembrança no formulário completo e no modal do "+".
export const semAssinatura = () => () => {};
export function lerFormaRecente(): string {
  try {
    return localStorage.getItem(CHAVE_FORMA_RECENTE) ?? "";
  } catch {
    return "";
  }
}
export function guardarFormaRecente(id: string) {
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
  cartoes,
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
  statusInicial,
  submitLabel,
  titulo,
}: Props) {
  const base = lancamento ?? modelo;
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const [tipo, setTipo] = useState<TipoLancamento>(base?.tipo ?? tipoInicial ?? "Despesa");
  // Padrão "eu" (decisão D6): o que é privado não vai para o parceiro sem a pessoa escolher. `inicial` vem de uma lista da
  // casa (ex.: compra do Mercado), que já é da família; o "Detalhar" do + traz o escopo que a pessoa escolheu.
  const [respType, setRespType] = useState<ResponsavelTipo>(
    base?.resp_type ?? inicial?.escopo ?? (inicial ? "casal" : "member"),
  );
  // A divisão do casal não alimenta nenhum número do app (a Divisão da casa usa a parte combinada de cada um): não se
  // pergunta. Ela segue no envio porque o banco a exige em todo gasto do casal: novo = 50/50 (100 se estiver sozinho na
  // família); numa edição, o que já estava gravado.
  const splitPct = lancamento?.split_pct ?? (members.length > 1 ? 50 : 100);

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
  // Receita não cai em Crédito: a forma lembrada que não serve ao tipo cede lugar ao Pix (ou à primeira que serve).
  const formasDoTipo =
    tipo === "Receita" ? formasPagamento.filter((f) => !ehCredito(f.nome)) : formasPagamento;
  const formaBruta = formaEscolhida ?? formaSugerida;
  const formaPagamentoId = formasDoTipo.some((f) => f.id === formaBruta) || (lancamento && formaBruta === base?.forma_pagamento_id)
    ? formaBruta
    : (formasDoTipo.find((f) => f.nome.toLowerCase().includes("pix")) ?? formasDoTipo[0])?.id ?? "";
  const [statusPagamento, setStatusPagamento] = useState<StatusPagamento>(
    lancamento?.status_pagamento ?? statusInicial ?? "Pago",
  );

  const valorInicialNum = base ? base.valor : inicial?.valor ? Number(inicial.valor) : 0;
  const [valor, setValor] = useState(
    valorInicialNum > 0 ? valorInicialNum.toFixed(2) : "",
  );
  const [valorDisplay, setValorDisplay] = useState(
    valorInicialNum > 0 ? formatarCentavosBRL(valorInicialNum) : "",
  );
  const [valorTocado, setValorTocado] = useState(valorInicialNum > 0);
  // Último valor pago nesta descrição: vira um botão "Usar R$ X", nunca entra sozinho no campo (mercado e Uber variam).
  const [valorDoUltimo, setValorDoUltimo] = useState(0);

  const [descricao, setDescricao] = useState(base?.descricao ?? inicial?.descricao ?? "");
  const [data, setData] = useState(lancamento?.data ?? inicial?.data ?? hojeSP());
  const [outroDia, setOutroDia] = useState(false);
  const [dataPagamento, setDataPagamento] = useState(lancamento?.data_pagamento ?? "");
  const [parcelas, setParcelas] = useState(1);
  // "Outro…": número digitado (16x, 18x, 24x…) até o limite de 48 que a action aplica.
  const [parcelasLivre, setParcelasLivre] = useState(false);
  const [parcelasTexto, setParcelasTexto] = useState("");

  const categoriasDoTipo = useMemo(
    () => categorias.filter((c) => categoriaServeTipo(c.nivel1, tipo)),
    [categorias, tipo],
  );
  // Sem modelo nem lista de origem, a categoria nasce vazia: o histórico da descrição preenche, ou a pessoa escolhe.
  // Marcar a mais usada sem avisar fazia "Pix de Uber" virar "Mercado" sem ninguém notar.
  const [categoriaId, setCategoriaId] = useState(base?.categoria_id ?? inicial?.categoriaId ?? "");
  const [projetoEscolhido, setProjetoEscolhido] = useState(base?.projeto_id ?? inicial?.projetoId ?? "");
  // Escolhido pelo chip "Faz parte de…?" (ou vindo dele, pelo "Detalhar"): só vale enquanto a data e o escopo servirem.
  // Escolhido em "Mais opções", fica mesmo fora do período.
  const [projetoPorSugestao, setProjetoPorSugestao] = useState(!base && !!inicial?.projetoId);
  const [contaEscolhida, setContaEscolhida] = useState(base?.conta_id ?? "");
  const [pagoPor, setPagoPor] = useState(lancamento ? (lancamento.pago_por ?? "") : meuMembroId);
  const [semValor, setSemValor] = useState(false);
  const [semCategoria, setSemCategoria] = useState(false);
  const [semForma, setSemForma] = useState(false);
  const [cartaoEscolhido, setCartaoEscolhido] = useState(lancamento?.cartao_id ?? "");
  const [semCartao, setSemCartao] = useState(false);
  const [faturaEscolhida, setFaturaEscolhida] = useState("");
  const [categoriaTocada, setCategoriaTocada] = useState(!!base || !!inicial?.categoriaId);
  // Abre já aberto na edição e quando o "Detalhar" do + trouxe o local (para a pessoa ver o que vai salvar).
  const [detalhesAbertos, setDetalhesAbertos] = useState(!!lancamento || !!inicial?.fornecedor);
  const [quemComoAberto, setQuemComoAberto] = useState(!!base);

  const formaSelecionada = formasPagamento.find((f) => f.id === formaPagamentoId);
  const isCredito = ehCredito(formaSelecionada?.nome);
  const parcelavel = tipo === "Despesa" && isCredito && !lancamento;
  const parcelado = parcelavel && parcelas > 1;

  // Cartão (0028): só em gasto no Crédito, com a regra de escopo das contas (o da família só em gasto da família).
  const noCredito = tipo === "Despesa" && isCredito;
  const cartoesDoEscopo = cartoes.filter(
    (c) => contaServeResp(c, respType) && (!c.arquivado || c.id === lancamento?.cartao_id),
  );
  const cartaoId = !noCredito
    ? ""
    : cartoesDoEscopo.some((c) => c.id === cartaoEscolhido)
      ? cartaoEscolhido
      : !lancamento && cartoesDoEscopo.length === 1
        ? cartoesDoEscopo[0].id // um cartão só: já vem escolhido
        : "";
  const cartao = cartoesDoEscopo.find((c) => c.id === cartaoId);
  // Compra da família no cartão pessoal do outro (o RLS o esconde daqui): nem o cartão nem a conta vão no formulário,
  // para editar a descrição não tirar a compra da fatura dele (o banco também recusa).
  const cartaoInvisivel = !!lancamento?.cartao_id && !cartoes.some((c) => c.id === lancamento.cartao_id);
  // Na criação, a pessoa escolhe a fatura (a do fechamento já vem marcada) e as parcelas seguem nas faturas seguintes;
  // a action recalcula igual. Na edição, o vencimento gravado fica.
  const faturasDoCartao = cartao && !lancamento && data ? faturasPossiveis(data, cartao.dia_fechamento, cartao.dia_vencimento) : [];
  const fatura = faturasDoCartao.includes(faturaEscolhida) ? faturaEscolhida : faturasDoCartao[1];
  const vencimentosNoCartao =
    cartao && fatura ? vencimentosDasParcelas(fatura, parcelado ? parcelas : 1, cartao.dia_vencimento) : null;
  const formaNome = (formaSelecionada?.nome ?? "").toLowerCase();
  const doBanco = formaNome.includes("pix") || formaNome.includes("débito");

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
  const projetosSugeridos = tipo === "Despesa" ? projetosDoPeriodo(projetos, data, respType, meuMembroId) : [];
  const projetoId =
    projetosDoEscopo.some((p) => p.id === projetoEscolhido) &&
    (!projetoPorSugestao || projetosSugeridos.some((p) => p.id === projetoEscolhido))
      ? projetoEscolhido
      : "";
  const contasDoEscopo = contas.filter(
    (c) => contaServeResp(c, respType) && (!c.arquivada || c.id === lancamento?.conta_id),
  );
  const contaId = contasDoEscopo.some((c) => c.id === contaEscolhida) ? contaEscolhida : "";
  const contaInvisivel = !!lancamento?.conta_id && !contas.some((c) => c.id === lancamento.conta_id);
  const perguntaPagador = tipo === "Despesa" && respType === "casal" && members.length > 1;
  const opcoesPagador = members.map((m) => ({
    id: m.id,
    nome: m.profiles?.display_name ?? "—",
  }));
  const mostrarVence = !vencimentosNoCartao && !parcelado && statusPagamento === "A Pagar";
  const quemComoVisivel = quemComoAberto || noCredito || semForma || semCartao;
  const resumoQuemComo = [
    formaSelecionada?.nome,
    members.length > 1 ? (respType === "casal" ? familia : (eu?.profiles?.display_name ?? "Eu")) : null,
    cartao?.nome,
    "alterar",
  ]
    .filter(Boolean)
    .join(" · ");
  const erro = semValor
    ? "O valor precisa ser maior que zero."
    : semCategoria
    ? "Selecione uma categoria."
    : semForma
      ? "Selecione a forma de pagamento."
      : semCartao
        ? "Escolha o cartão."
        : serverError;

  const hoje = hojeSP();
  const ontem = somarDias(hoje, -1);
  const dataLivre = outroDia || (data !== hoje && data !== ontem);

  function atualizarValorMoeda(bruto: string) {
    const num = digitosParaValor(bruto);
    setValorDisplay(formatarCentavosBRL(num));
    setValor(num > 0 ? num.toFixed(2) : "");
    setValorTocado(num > 0);
    setValorDoUltimo(0);
    setSemValor(false);
  }

  function escolherTipo(novo: TipoLancamento) {
    setTipo(novo);
    if (categoriaSelecionada && !categoriaServeTipo(categoriaSelecionada.nivel1, novo)) {
      setCategoriaId("");
      setCategoriaTocada(false);
      sugerirPeloHistorico(descricao, novo, true);
    }
  }

  function escolherCategoria(id: string) {
    setCategoriaId(id);
    setCategoriaTocada(true);
    setSemCategoria(false);
  }

  // `tipoAlvo`/`refazer`: ao trocar Despesa↔Receita a categoria é refeita para o tipo novo (o estado ainda é o antigo).
  function sugerirPeloHistorico(textoDesc: string, tipoAlvo: TipoLancamento = tipo, refazer = false) {
    if (refazer || !categoriaTocada) {
      const doTipo = categorias.filter((c) => categoriaServeTipo(c.nivel1, tipoAlvo));
      const id = categoriaSugerida(sugestoesCategoria.porDescricao, textoDesc);
      if (id && doTipo.some((c) => c.id === id)) {
        setCategoriaId(id);
        setSemCategoria(false);
      } else {
        const interpretado = interpretarTextoLivre(textoDesc, {
          formas: formasPagamento,
          categorias,
          porDescricao: sugestoesCategoria.porDescricao,
          tipo: tipoAlvo,
        });
        if (interpretado.categoriaId && doTipo.some((c) => c.id === interpretado.categoriaId)) {
          setCategoriaId(interpretado.categoriaId);
          setSemCategoria(false);
        }
      }
    }
    if (!valorTocado) {
      const ultimoVal = valorSugerido(ultimosValores, textoDesc);
      setValorDoUltimo(ultimoVal && ultimoVal > 0 ? ultimoVal : 0);
    }
  }

  return (
    <form
      className="form-estreito"
      onSubmit={(ev) => {
        ev.preventDefault();
        // "0" esvazia o campo da máscara: a mensagem do app diz o motivo, no lugar do aviso genérico do navegador.
        if (!(Number(valor) > 0)) {
          setSemValor(true);
          document.getElementById("valor-display")?.focus();
          return;
        }
        if (!categoriaId) {
          setSemCategoria(true);
          return;
        }
        if (!formaPagamentoId) {
          setSemForma(true);
          return;
        }
        // Com cartão cadastrado, a compra nova no Crédito precisa dizer em qual: é o que monta a fatura.
        if (!lancamento && noCredito && cartoesDoEscopo.length > 0 && !cartaoId) {
          setSemCartao(true);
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
        {lancamento?.parcela_total != null && lancamento.parcela_total > 1 && (
          <p className="form-hint" style={{ marginTop: -6, marginBottom: 14 }}>
            Esta é a parcela {lancamento.parcela_num}/{lancamento.parcela_total}: o que mudar aqui vale só para ela, não para
            as outras parcelas.
          </p>
        )}

        <div className="form-group">
          <div className="tipo-grid" role="group" aria-label="Tipo do lançamento">
            <button
              type="button"
              className={`tipo-btn ${tipo === "Despesa" ? "active-despesa" : ""}`}
              aria-pressed={tipo === "Despesa"}
              onClick={() => escolherTipo("Despesa")}
            >
              <TrendingDown size={18} aria-hidden /> Despesa
            </button>
            <button
              type="button"
              className={`tipo-btn ${tipo === "Receita" ? "active-receita" : ""}`}
              aria-pressed={tipo === "Receita"}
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
            aria-invalid={semValor || undefined}
          />
          <input type="hidden" name="valor" value={valor} />
          {valorDoUltimo > 0 && !valorTocado && (
            <button
              type="button"
              className="chip"
              style={{ marginTop: 8 }}
              onClick={() => {
                setValor(valorDoUltimo.toFixed(2));
                setValorDisplay(formatarCentavosBRL(valorDoUltimo));
                setValorTocado(true);
                setValorDoUltimo(0);
                setSemValor(false);
              }}
            >
              Usar {fmtBRL(valorDoUltimo)} (último desta descrição)
            </button>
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
            tipo={tipo}
          />
          <input type="hidden" name="categoriaId" value={categoriaId} />
        </div>

        <input type="hidden" name="statusPagamento" value={statusPagamento} />
        {/* No cartão, a compra fica a pagar até a fatura ser paga: não se pergunta. */}
        {!parcelado && !vencimentosNoCartao && (
          <div className="form-group">
            <div className="tipo-grid" role="group" aria-label={tipo === "Receita" ? "Recebimento" : "Pagamento"}>
              <button
                type="button"
                className={`tipo-btn ${statusPagamento === "Pago" ? "active-escolhido" : ""}`}
                aria-pressed={statusPagamento === "Pago"}
                onClick={() => setStatusPagamento("Pago")}
              >
                <Check size={18} aria-hidden /> {tipo === "Receita" ? "Já recebi" : "Já paguei"}
              </button>
              <button
                type="button"
                className={`tipo-btn ${statusPagamento === "A Pagar" ? "active-escolhido" : ""}`}
                aria-pressed={statusPagamento === "A Pagar"}
                onClick={() => {
                  setStatusPagamento("A Pagar");
                  // Voltar de "pago" para "a pagar": a data do pagamento antigo não vira vencimento (a conta nasceria atrasada).
                  if (lancamento?.status_pagamento === "Pago") setDataPagamento("");
                }}
              >
                <Clock size={18} aria-hidden /> {tipo === "Receita" ? "Vou receber" : "Agendar"}
              </button>
            </div>
          </div>
        )}

        {mostrarVence && (
          <div className="form-group">
            <label className="form-label" htmlFor="dataPagamento">
              {tipo === "Receita" ? "Previsto para" : "Vence em"}
            </label>
            <input
              id="dataPagamento"
              name="dataPagamento"
              type="date"
              className="form-control"
              value={dataPagamento || data}
              onChange={(ev) => setDataPagamento(ev.target.value)}
              required
            />
          </div>
        )}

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

        {/* "Faz parte da viagem?": projetos com período em que a data cai, do mesmo escopo. Nunca marcado sozinho. */}
        {projetosSugeridos.length > 0 && (!projetoId || projetoPorSugestao) && (
          <div className="form-group">
            {projetosSugeridos.length > 1 && <span className="form-label">Faz parte de algum projeto?</span>}
            <Chips
              rotulo="Projeto do período"
              opcoes={projetosSugeridos.map((p) => ({
                id: p.id,
                nome: projetosSugeridos.length === 1 ? `Faz parte de ${p.icone} ${p.nome}?` : `${p.icone} ${p.nome}`,
              }))}
              valor={projetoId}
              onChange={(id) => {
                // Tocar de novo desmarca.
                setProjetoEscolhido(id === projetoId ? "" : id);
                setProjetoPorSugestao(true);
              }}
            />
          </div>
        )}

        {/* Quem e como: o padrão (você, Pix) cabe numa linha; só abre sozinho no Crédito, que precisa de cartão e parcelas. */}
        {!noCredito && (
          <button
            type="button"
            className="detalhes-toggle"
            aria-expanded={quemComoVisivel}
            aria-controls="lancamento-quem-como"
            onClick={() => setQuemComoAberto((aberto) => !aberto)}
          >
            <span className="detalhes-titulo">{resumoQuemComo}</span>
            {quemComoVisivel ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
          </button>
        )}

        <div id="lancamento-quem-como" hidden={!quemComoVisivel}>
        <div className="form-group">
          {/* Sozinho não há com quem dividir: a pergunta some (o valor segue no envio, como "só meu"). */}
          {members.length > 1 && (
            <>
              <span className="form-label" id="lancamento-de-quem">
                {tipo === "Receita" ? "De quem é esta receita?" : "De quem é este gasto?"}
              </span>
              <div className="resp-grid" role="group" aria-labelledby="lancamento-de-quem">
                <button
                  type="button"
                  className={`resp-btn ${respType === "member" ? "active-afonso" : ""}`}
                  aria-pressed={respType === "member"}
                  onClick={() => setRespType("member")}
                >
                  <User size={18} aria-hidden /> {eu?.profiles?.display_name ?? "Eu"}
                </button>
                <button
                  type="button"
                  className={`resp-btn ${respType === "casal" ? "active-casal" : ""}`}
                  aria-pressed={respType === "casal"}
                  onClick={() => setRespType("casal")}
                >
                  <Users size={18} aria-hidden /> {familia}
                </button>
              </div>
            </>
          )}
          <input type="hidden" name="respType" value={respType} />
          {respType === "casal" && <input type="hidden" name="splitPct" value={splitPct} />}
        </div>

        {/* Quem pagou: sempre visível em gastos do casal, com 1 toque e inicial do parceiro */}
        {perguntaPagador && (
          <div className="form-group">
            <label className="form-label">Quem pagou?</label>
            <ChipsPagador opcoes={opcoesPagador} valor={pagoPor} onChange={setPagoPor} />
            <input type="hidden" name="pago_por" value={pagoPor} />
          </div>
        )}

        <div className="form-group">
          <label className="form-label">{tipo === "Receita" ? "Forma de recebimento" : "Forma de pagamento"}</label>
          <Chips
            rotulo="Forma de pagamento"
            opcoes={formasDoTipo}
            valor={formaPagamentoId}
            onChange={(id) => {
              setFormaEscolhida(id);
              setSemForma(false);
            }}
          />
          <input type="hidden" name="formaPagamentoId" value={formaPagamentoId} />
          {noCredito && cartoes.length === 0 && !lancamento && (
            <p className="form-hint">
              Quer ver quanto vem em cada fatura? <Link href="/cartoes">Cadastre o cartão</Link> com o dia de fechamento.
            </p>
          )}
          {doBanco && contas.length === 0 && !lancamento && (
            <p className="form-hint">
              Quer acompanhar o saldo do banco? <Link href="/conta/contas">Cadastre a conta</Link>.
            </p>
          )}
        </div>

        {noCredito && cartoesDoEscopo.length > 0 && !cartaoInvisivel && (
          <div className="form-group">
            <label className="form-label">Qual cartão?</label>
            <Chips
              rotulo="Cartão"
              comMarca
              opcoes={[...(lancamento ? [{ id: "", nome: "Sem cartão" }] : []), ...cartoesDoEscopo]}
              valor={cartaoId}
              onChange={(id) => {
                setCartaoEscolhido(id);
                setSemCartao(false);
              }}
            />
            {cartao && vencimentosNoCartao && (
              <>
                <label className="form-label" style={{ marginTop: 10 }}>
                  {parcelado ? "1ª parcela na fatura que vence em" : "Entra na fatura que vence em"}
                </label>
                <Chips
                  rotulo="Fatura"
                  opcoes={faturasDoCartao.map((v) => ({ id: v, nome: fmtDataBR(v).slice(0, 5), completo: fmtDataBR(v) }))}
                  valor={fatura ?? ""}
                  onChange={setFaturaEscolhida}
                />
                <input type="hidden" name="fatura" value={fatura ?? ""} />
                <p className="form-hint" aria-live="polite">
                  {fatura === faturasDoCartao[1]
                    ? `Pelo fechamento (dia ${cartao.dia_fechamento}), é esta. Troque se o banco lançou em outra.`
                    : "Escolhida por você."}
                  {parcelado &&
                    (parcelas === 2
                      ? ` A outra parcela vai na fatura seguinte, em ${fmtDataBR(vencimentosNoCartao[1])}.`
                      : ` As outras ${parcelas - 1} parcelas vão nas faturas seguintes, até ${fmtDataBR(vencimentosNoCartao[vencimentosNoCartao.length - 1])}.`)}
                </p>
              </>
            )}
            {lancamento && cartaoId !== (lancamento.cartao_id ?? "") && (
              <p className="form-hint">Trocar o cartão não muda o vencimento: confira em “Mais opções”.</p>
            )}
          </div>
        )}
        {/* Só com cartão cadastrado: sem ele (ou antes da 0028) o campo nem vai, e a edição não mexe no cartão. */}
        {cartoes.length > 0 && !cartaoInvisivel && <input type="hidden" name="cartaoId" value={cartaoId} />}

        {/* Compra no cartão não sai de conta nenhuma agora: a conta entra ao pagar a fatura. */}
        {contas.length > 0 && !contaInvisivel && !cartaoId && !cartaoInvisivel && (
          <div className="form-group">
            <label className="form-label">
              {doBanco ? "De qual banco?" : "Conta"} <span>(opcional)</span>
            </label>
            {contasDoEscopo.length > 0 ? (
              <Chips
                rotulo="Conta"
                comMarca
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
              rotulo="Número de parcelas"
              opcoes={PARCELAS_RAPIDAS.map((n) => ({
                id: String(n),
                nome: n === 1 ? "À vista" : `${n}x`,
              }))}
              valor={parcelasLivre ? "" : String(parcelas)}
              onChange={(val) => {
                setParcelasLivre(false);
                setParcelas(Number(val));
              }}
            >
              <button
                type="button"
                className="chip"
                aria-pressed={parcelasLivre}
                onClick={() => {
                  setParcelasLivre(true);
                  setParcelasTexto("");
                  setParcelas(1);
                }}
              >
                Outro…
              </button>
            </Chips>
            {parcelasLivre && (
              // Sem número válido (vazio, 1, mais de 48) o navegador não deixa salvar: não vira "à vista" por engano.
              <input
                type="number"
                inputMode="numeric"
                min={2}
                max={48}
                step={1}
                required
                autoFocus
                className="form-control"
                style={{ marginTop: 8 }}
                aria-label="Em quantas vezes (de 2 a 48)"
                placeholder="Ex.: 16 (de 2 a 48)"
                value={parcelasTexto}
                onChange={(ev) => {
                  const texto = ev.target.value;
                  const n = Number(texto);
                  setParcelasTexto(texto);
                  setParcelas(Number.isInteger(n) && n >= 2 && n <= 48 ? n : 1);
                }}
              />
            )}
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
                    Vence de {fmtDataBR(vencimentosNoCartao?.[0] ?? primeira.dataPagamento)} a{" "}
                    {fmtDataBR(vencimentosNoCartao?.[vencimentosNoCartao.length - 1] ?? ultima.dataPagamento)}
                  </>
                ) : (
                  "O valor acima é o total da compra, dividido nas parcelas."
                )}
              </p>
            )}
          </div>
        )}
        </div>

        <button
          type="button"
          className="detalhes-toggle"
          aria-expanded={detalhesAbertos}
          aria-controls="lancamento-detalhes"
          onClick={() => setDetalhesAbertos((aberto) => !aberto)}
        >
          <span className="detalhes-titulo">Mais opções (projeto, {tipo === "Receita" ? "origem" : "onde foi"}, observação)</span>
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
                onChange={(id) => {
                  setProjetoEscolhido(id);
                  setProjetoPorSugestao(false);
                }}
              />
              <input type="hidden" name="projetoId" value={projetoId} />
            </div>
          )}

          {/* Texto livre antigo ("Cartão / banco"): sem leitor em tela alguma, mas a edição o regrava; fica escondido para não apagar. */}
          <input type="hidden" name="conta" defaultValue={base?.conta ?? ""} />

          <div className="form-group">
            <label className="form-label" htmlFor="fornecedor">
              {tipo === "Receita" ? "Origem" : "Onde foi?"} <span>(opcional)</span>
            </label>
            <input
              id="fornecedor"
              name="fornecedor"
              type="text"
              className="form-control"
              defaultValue={base?.fornecedor ?? inicial?.fornecedor ?? ""}
              placeholder={tipo === "Receita" ? undefined : "Ex.: iFood, Posto Shell, Padaria do Zé"}
              maxLength={200}
              list="sugestoes-fornecedor"
              autoComplete="off"
            />
            <datalist id="sugestoes-fornecedor">
              {sugestoesFornecedor.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          {/* No cartão, o vencimento vem da fatura: o campo some para não prometer uma data que a action ignora. */}
          {!vencimentosNoCartao && !mostrarVence && (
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
          )}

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
