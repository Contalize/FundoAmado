"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { Check, ChevronDown, ChevronUp, Clock, TrendingDown, TrendingUp, User, Users } from "lucide-react";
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
import { contaServeResp } from "@/lib/contas";
import { hojeSP } from "@/lib/periodo";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import {
  categoriaServeTipo,
  categoriaSugerida,
  gerarParcelas,
  interpretarTextoLivre,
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
  // Contas do saldo (0008); vazia antes da migration ou sem nenhuma cadastrada: o campo some.
  contas: ContaOpcao[];
  members: HouseholdMember[];
  // Só o próprio usuário pode ser "dono" de um gasto individual.
  meuMembroId: string;
  // Nome da família: é o rótulo do que é de todos.
  familia: string;
  // Valores já usados em lançamentos anteriores (datalist), do mais frequente ao menos.
  sugestoesConta: string[];
  sugestoesFornecedor: string[];
  // Atalhos de categoria: as mais usadas e a que costuma acompanhar cada descrição.
  sugestoesCategoria: SugestoesCategoria;
  action: (state: ActionResult, formData: FormData) => Promise<ActionResult>;
  lancamento?: Lancamento;
  // "Repetir": um lançamento antigo que só preenche o formulário (a data é hoje); é um lançamento NOVO.
  modelo?: Lancamento;
  // Começo sugerido (ex.: fechar a compra do mercado): descrição, categoria e, se houver, o valor ("123.45").
  inicial?: { descricao: string; categoriaId?: string; valor?: string };
  // Tipo com que um lançamento novo abre (ex.: "Lance a renda" no Início abre em Receita); sem ele, Despesa.
  tipoInicial?: TipoLancamento;
  submitLabel: string;
  titulo: string;
}

const initialState: ActionResult = { error: null };
const PARCELAS_OPCOES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24, 36, 48];

// Última forma de pagamento usada, por dispositivo. localStorage pode estar bloqueado (modo
// privado, dados do site desativados): nesse caso o campo simplesmente começa vazio.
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
  sugestoesConta,
  sugestoesFornecedor,
  sugestoesCategoria,
  action,
  lancamento,
  modelo,
  inicial,
  tipoInicial,
  submitLabel,
  titulo,
}: Props) {
  // O que preenche os campos: o lançamento que se edita ou o que se repete.
  const base = lancamento ?? modelo;
  // Sem <form action>: o React 19 reseta os campos depois de qualquer action, mesmo com erro.
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const [tipo, setTipo] = useState<TipoLancamento>(base?.tipo ?? tipoInicial ?? "Despesa");
  const [respType, setRespType] = useState<ResponsavelTipo>(base?.resp_type ?? (inicial ? "casal" : "member"));
  // A divisão do casal não alimenta nenhum número do app (a Divisão da casa usa a parte combinada de cada um): não se
  // pergunta. Ela segue no envio porque o banco a exige em todo gasto do casal: novo = 50/50 (100 se estiver sozinho na
  // família); numa edição, o que já estava gravado.
  const splitPct = lancamento?.split_pct ?? (members.length > 1 ? 50 : 100);
  // Forma de pagamento nunca é "a primeira da lista": ou vem da edição, ou é a última que este
  // dispositivo usou num lançamento novo (destacada no campo, pra ninguém gravar sem perceber),
  // ou fica vazia e o usuário escolhe. useSyncExternalStore (e não useState com localStorage)
  // porque o servidor renderiza vazio: ler direto no useState diverge do HTML na hidratação,
  // e a forma "crédito" ainda mostraria o bloco de parcelas só no cliente.
  const formaRecente = useSyncExternalStore(semAssinatura, lerFormaRecente, () => "");
  const [formaEscolhida, setFormaEscolhida] = useState<string | null>(
    base?.forma_pagamento_id ?? null,
  );
  const formaSugerida =
    !lancamento && formasPagamento.some((f) => f.id === formaRecente) ? formaRecente : "";
  const formaPagamentoId = formaEscolhida ?? formaSugerida;
  const formaPreSelecionada = formaEscolhida === null && formaSugerida !== "";
  const [statusPagamento, setStatusPagamento] = useState<StatusPagamento>(
    lancamento?.status_pagamento ?? "Pago",
  );
  // Controlados só porque o preview das parcelas, o atalho rápido e o resumo de "Mais detalhes" precisam deles.
  const [valor, setValor] = useState(base ? base.valor.toFixed(2) : (inicial?.valor ?? ""));
  const [descricao, setDescricao] = useState(base?.descricao ?? inicial?.descricao ?? "");
  const [atalho, setAtalho] = useState("");
  const [data, setData] = useState(lancamento?.data ?? hojeSP());
  const [dataPagamento, setDataPagamento] = useState(lancamento?.data_pagamento ?? "");
  const [parcelas, setParcelas] = useState(1);
  const [categoriaId, setCategoriaId] = useState(base?.categoria_id ?? inicial?.categoriaId ?? "");
  const [projetoEscolhido, setProjetoEscolhido] = useState(base?.projeto_id ?? "");
  const [contaEscolhida, setContaEscolhida] = useState(base?.conta_id ?? "");
  // Quem pagou (0020): novo, repetir e fechar a compra começam com quem está lançando (troca em um toque); na
  // edição vale o gravado, e sem pagador fica "Não informado" (o app não atribui sozinho a quem não pagou).
  const [pagoPor, setPagoPor] = useState(lancamento ? (lancamento.pago_por ?? "") : meuMembroId);
  const [semCategoria, setSemCategoria] = useState(false);
  const [semForma, setSemForma] = useState(false);
  // Sugestão pela descrição só vale enquanto ninguém escolheu a categoria à mão (ao editar, a
  // categoria que já está gravada conta como escolhida).
  const [categoriaTocada, setCategoriaTocada] = useState(!!base || !!inicial?.categoriaId);
  const [categoriaDoHistorico, setCategoriaDoHistorico] = useState(false);
  // Ao editar o usuário veio mexer em algum detalhe: já abre.
  const [detalhesAbertos, setDetalhesAbertos] = useState(!!lancamento);

  const formaSelecionada = formasPagamento.find((f) => f.id === formaPagamentoId);
  const isCredito = (formaSelecionada?.nome ?? "").toLowerCase().includes("crédito");
  // Receita não parcela; edição também não (as parcelas já existem como lançamentos).
  const parcelavel = tipo === "Despesa" && isCredito && !lancamento;
  const parcelado = parcelavel && parcelas > 1;

  // Mesma função que a action usa pra gravar: o que a tela promete é o que vai pro banco.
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

  const categoriasDoTipo = useMemo(
    () => categorias.filter((c) => categoriaServeTipo(c.nivel1, tipo)),
    [categorias, tipo],
  );

  const categoriaSelecionada = categorias.find((c) => c.id === categoriaId);
  const eu = members.find((m) => m.id === meuMembroId);
  // O projeto precisa ter o mesmo responsável do lançamento (Casal ↔ Casal, "eu" ↔ "eu").
  // Ao trocar o responsável a escolha some sozinha ("Sem projeto") e o vínculo é desfeito.
  const projetosDoEscopo = projetos.filter(
    (p) => p.resp_type === respType && (p.status === "Ativo" || p.id === lancamento?.projeto_id),
  );
  const projetoId = projetosDoEscopo.some((p) => p.id === projetoEscolhido) ? projetoEscolhido : "";
  // Conta do casal só recebe lançamento do casal (contaServeResp); a arquivada só aparece se já é a
  // deste lançamento. Mesma regra do projeto: trocar o responsável desfaz a escolha que deixou de servir.
  const contasDoEscopo = contas.filter(
    (c) => contaServeResp(c, respType) && (!c.arquivada || c.id === lancamento?.conta_id),
  );
  const contaId = contasDoEscopo.some((c) => c.id === contaEscolhida) ? contaEscolhida : "";
  // Conta que este usuário não enxerga (a pessoal do outro, num lançamento do casal): o campo nem aparece
  // nem vai no envio, para salvar a edição não desfazer o vínculo sem ninguém ter visto.
  const contaInvisivel = !!lancamento?.conta_id && !contas.some((c) => c.id === lancamento.conta_id);
  // Só a despesa do casal entra na divisão; sozinho na família não há o que perguntar. Sem o campo no envio, a
  // action decide: individual ou receita fica sem pagador; num novo, quem lança; numa edição, não mexe.
  const perguntaPagador = tipo === "Despesa" && respType === "casal" && members.length > 1;
  const opcoesPagador = [
    ...members.map((m) => ({ id: m.id, nome: m.profiles?.display_name ?? "—" })),
    { id: "", nome: "Não informado" },
  ];
  const nomePagador = pagoPor ? opcoesPagador.find((o) => o.id === pagoPor)?.nome : undefined;
  const erro = semCategoria
    ? "Selecione uma categoria."
    : semForma
      ? "Selecione a forma de pagamento."
      : serverError;

  // Parcela nasce sempre "A Pagar" (a action ignora o status), então não entra no resumo.
  const resumo = [
    !data ? "Sem data" : data === hojeSP() ? "Hoje" : fmtDataBR(data),
    ...(parcelado ? [] : [statusPagamento]),
    ...(perguntaPagador && nomePagador ? [`Pago por ${nomePagador}`] : []),
  ].join(" · ");

  function escolherTipo(novo: TipoLancamento) {
    setTipo(novo);
    // A categoria escolhida pode não existir no outro tipo (ex.: supermercado numa Receita).
    if (categoriaSelecionada && !categoriaServeTipo(categoriaSelecionada.nivel1, novo)) {
      setCategoriaId("");
      setCategoriaDoHistorico(false);
    }
  }

  function escolherCategoria(id: string) {
    setCategoriaId(id);
    setCategoriaTocada(true);
    setCategoriaDoHistorico(false);
    setSemCategoria(false);
  }

  // Ao sair da descrição: se já houve lançamento com esse nome, a categoria dele vem preenchida.
  // Só mexe no que o próprio histórico preencheu, nunca no que a pessoa escolheu.
  function sugerirCategoria(descricao: string) {
    if (categoriaTocada) return;
    const id = categoriaSugerida(sugestoesCategoria.porDescricao, descricao);
    if (id && categoriasDoTipo.some((c) => c.id === id)) {
      setCategoriaId(id);
      setCategoriaDoHistorico(true);
      setSemCategoria(false);
    } else if (categoriaDoHistorico) {
      setCategoriaId("");
      setCategoriaDoHistorico(false);
    }
  }

  function aplicarAtalho() {
    if (!atalho.trim()) return;
    const r = interpretarTextoLivre(atalho, {
      formas: formasPagamento,
      categorias,
      porDescricao: sugestoesCategoria.porDescricao,
      tipo,
    });
    if (r.valor !== null) setValor(r.valor.toFixed(2));
    if (r.descricao) setDescricao(r.descricao);
    if (r.formaPagamentoId) {
      setFormaEscolhida(r.formaPagamentoId);
      setSemForma(false);
    }
    if (r.categoriaId) {
      setCategoriaId(r.categoriaId);
      setCategoriaTocada(true);
      setCategoriaDoHistorico(false);
      setSemCategoria(false);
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
        // Antes da action: no sucesso ela redireciona e o que vier depois não roda. Só lançamento
        // novo conta como "última usada"; corrigir um antigo não muda a sugestão.
        if (!lancamento && formaPagamentoId) guardarFormaRecente(formaPagamentoId);
        const formData = new FormData(ev.currentTarget);
        startTransition(async () => {
          const { error } = await action(initialState, formData);
          setServerError(error);
          // O campo com problema pode estar no bloco recolhido.
          if (error) setDetalhesAbertos(true);
        });
      }}
    >
      <div className="card">
        <h1 className="card-title" style={{ marginTop: 0, marginBottom: 14 }}>
          {titulo}
        </h1>

        {!lancamento && !modelo && !inicial && (
          <div className="form-group">
            <label className="form-label" htmlFor="atalho-rapido">
              Atalho rápido: ex. mercado 87,50 pix
            </label>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                id="atalho-rapido"
                type="text"
                className="form-control"
                placeholder="Atalho rápido: ex. mercado 87,50 pix"
                value={atalho}
                onChange={(ev) => setAtalho(ev.target.value)}
                onKeyDown={(ev) => {
                  if (ev.key === "Enter") {
                    ev.preventDefault();
                    aplicarAtalho();
                  }
                }}
              />
              <button type="button" className="row-action-btn pago" onClick={aplicarAtalho}>
                Preencher
              </button>
            </div>
          </div>
        )}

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
          <label className="form-label" htmlFor="valor">
            Valor (R$)
          </label>
          <input
            id="valor"
            name="valor"
            type="number"
            className="form-control input-value"
            placeholder="0,00"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={valor}
            onChange={(ev) => setValor(ev.target.value)}
            autoFocus={!lancamento}
            required
          />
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
            placeholder="Ex: Supermercado, aluguel..."
            value={descricao}
            onChange={(ev) => setDescricao(ev.target.value)}
            onBlur={(ev) => sugerirCategoria(ev.target.value)}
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

        <div className="form-group">
          <label className="form-label">
            {tipo === "Receita" ? "De quem é esta receita?" : "De quem é este gasto?"}
          </label>
          <div className="resp-grid">
            <button
              type="button"
              className={`resp-btn ${respType === "member" ? "active-afonso" : ""}`}
              onClick={() => setRespType("member")}
            >
              <User size={18} aria-hidden /> {eu?.profiles?.display_name ?? "Eu"}
            </button>
            <button
              type="button"
              className={`resp-btn ${respType === "casal" ? "active-casal" : ""}`}
              onClick={() => setRespType("casal")}
            >
              <Users size={18} aria-hidden /> {familia}
            </button>
          </div>
          <input type="hidden" name="respType" value={respType} />
        </div>

        {respType === "casal" && <input type="hidden" name="splitPct" value={splitPct} />}

        {/* Obrigatória e fora do bloco recolhido (senão todo lançamento o abriria). Pode vir
            pré-selecionada com a última usada, mas sempre destacada e editável. */}
        <div className="form-group">
          <label className="form-label">Forma de pagamento</label>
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
            <p className="form-hint pre-selecionado">Última usada: confira antes de salvar.</p>
          )}
        </div>

        {/* Sempre no envio quando há contas (mesmo vazio): é o que desfaz o vínculo ao editar. */}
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
            <label className="form-label" htmlFor="parcelas">
              Número de Parcelas
            </label>
            <select
              id="parcelas"
              name="parcelas"
              className="form-control"
              value={parcelas}
              onChange={(ev) => setParcelas(Number(ev.target.value))}
            >
              {PARCELAS_OPCOES.map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "1x (à vista no crédito)" : `${n}x`}
                </option>
              ))}
            </select>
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
          <span className="detalhes-titulo">Mais detalhes</span>
          <span className="detalhes-resumo">{resumo}</span>
          {detalhesAbertos ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
        </button>

        {/* hidden (não desmontado): os campos recolhidos continuam indo no FormData. */}
        <div id="lancamento-detalhes" hidden={!detalhesAbertos}>
          {projetos.length > 0 && (
            <div className="form-group">
              <label className="form-label" htmlFor="projetoId">
                Projeto <span>(opcional)</span>
              </label>
              <select
                id="projetoId"
                name="projetoId"
                className="form-control"
                value={projetoId}
                onChange={(ev) => setProjetoEscolhido(ev.target.value)}
              >
                <option value="">Sem projeto</option>
                {projetosDoEscopo.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.icone} {p.nome}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="form-group">
            <label className="form-label" htmlFor="conta">
              Cartão / banco <span>(opcional)</span>
            </label>
            <input
              id="conta"
              name="conta"
              type="text"
              className="form-control"
              placeholder="Ex: Nubank, Itaú..."
              defaultValue={base?.conta ?? ""}
              list="sugestoes-conta"
              autoComplete="off"
            />
            <datalist id="sugestoes-conta">
              {sugestoesConta.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="fornecedor">
              Fornecedor <span>(opcional)</span>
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

          {/* Sem required: dentro do bloco recolhido o navegador não teria onde mostrar o aviso. */}
          <div className="form-group">
            <label className="form-label" htmlFor="data">
              Data de competência
            </label>
            <input
              id="data"
              name="data"
              type="date"
              className="form-control"
              value={data}
              onChange={(ev) => setData(ev.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="dataPagamento">
              {tipo === "Receita"
                ? "Data de recebimento"
                : parcelado
                  ? "Vencimento da 1ª parcela"
                  : "Data de pagamento"}{" "}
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

          <input type="hidden" name="statusPagamento" value={statusPagamento} />
          {!parcelado && (
            <div className="form-group">
              <label className="form-label">Status</label>
              <div className="tipo-grid">
                <button
                  type="button"
                  className={`tipo-btn ${statusPagamento === "Pago" ? "active-receita" : ""}`}
                  onClick={() => setStatusPagamento("Pago")}
                >
                  <Check size={18} aria-hidden /> Pago
                </button>
                <button
                  type="button"
                  className={`tipo-btn ${statusPagamento === "A Pagar" ? "active-despesa" : ""}`}
                  onClick={() => setStatusPagamento("A Pagar")}
                >
                  <Clock size={18} aria-hidden /> A pagar
                </button>
              </div>
            </div>
          )}

          {perguntaPagador && (
            <div className="form-group">
              <label className="form-label">Quem pagou</label>
              <Chips rotulo="Quem pagou" opcoes={opcoesPagador} valor={pagoPor} onChange={setPagoPor} />
              <input type="hidden" name="pago_por" value={pagoPor} />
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

      {/* Fora do cartão e colada na base da tela: o botão (e o erro, que precisa estar à vista
          quando o toque falha) nunca ficam abaixo da dobra. */}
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
