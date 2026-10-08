"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import type {
  Categoria,
  FormaPagamento,
  HouseholdMember,
  Lancamento,
  Projeto,
  ResponsavelTipo,
  StatusPagamento,
  TipoLancamento,
} from "@/lib/supabase/types";
import { hojeSP } from "@/lib/periodo";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { categoriaServeTipo, gerarParcelas } from "@/lib/lancamentos";
import type { ActionResult } from "@/lib/actions";
import { CategoriaPicker } from "./CategoriaPicker";

export type ProjetoOpcao = Pick<Projeto, "id" | "nome" | "icone" | "resp_type" | "status">;

interface Props {
  categorias: Categoria[];
  formasPagamento: FormaPagamento[];
  projetos: ProjetoOpcao[];
  members: HouseholdMember[];
  // Só o próprio usuário pode ser "dono" de um gasto individual.
  meuMembroId: string;
  // Valores já usados em lançamentos anteriores (datalist), do mais frequente ao menos.
  sugestoesConta: string[];
  sugestoesFornecedor: string[];
  action: (state: ActionResult, formData: FormData) => Promise<ActionResult>;
  lancamento?: Lancamento;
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
  members,
  meuMembroId,
  sugestoesConta,
  sugestoesFornecedor,
  action,
  lancamento,
  submitLabel,
  titulo,
}: Props) {
  // Sem <form action>: o React 19 reseta os campos depois de qualquer action, mesmo com erro.
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const [tipo, setTipo] = useState<TipoLancamento>(lancamento?.tipo ?? "Despesa");
  const [respType, setRespType] = useState<ResponsavelTipo>(lancamento?.resp_type ?? "member");
  // Sozinho na família, "Casal" é 100% de quem lança (não há com quem dividir).
  const [splitPct, setSplitPct] = useState(lancamento?.split_pct ?? (members.length > 1 ? 50 : 100));
  // Forma de pagamento nunca é "a primeira da lista": ou vem da edição, ou é a última que este
  // dispositivo usou num lançamento novo (destacada no campo, pra ninguém gravar sem perceber),
  // ou fica vazia e o usuário escolhe. useSyncExternalStore (e não useState com localStorage)
  // porque o servidor renderiza vazio: ler direto no useState diverge do HTML na hidratação,
  // e a forma "crédito" ainda mostraria o bloco de parcelas só no cliente.
  const formaRecente = useSyncExternalStore(semAssinatura, lerFormaRecente, () => "");
  const [formaEscolhida, setFormaEscolhida] = useState<string | null>(
    lancamento?.forma_pagamento_id ?? null,
  );
  const formaSugerida =
    !lancamento && formasPagamento.some((f) => f.id === formaRecente) ? formaRecente : "";
  const formaPagamentoId = formaEscolhida ?? formaSugerida;
  const formaPreSelecionada = formaEscolhida === null && formaSugerida !== "";
  const [statusPagamento, setStatusPagamento] = useState<StatusPagamento>(
    lancamento?.status_pagamento ?? "Pago",
  );
  // Controlados só porque o preview das parcelas e o resumo de "Mais detalhes" precisam deles.
  const [valor, setValor] = useState(lancamento ? lancamento.valor.toFixed(2) : "");
  const [data, setData] = useState(lancamento?.data ?? hojeSP());
  const [dataPagamento, setDataPagamento] = useState(lancamento?.data_pagamento ?? "");
  const [parcelas, setParcelas] = useState(1);
  const [categoriaId, setCategoriaId] = useState(lancamento?.categoria_id ?? "");
  const [projetoEscolhido, setProjetoEscolhido] = useState(lancamento?.projeto_id ?? "");
  const [semCategoria, setSemCategoria] = useState(false);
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
  const membro1 = members[0];
  const membro2 = members[1];
  const eu = members.find((m) => m.id === meuMembroId);
  // O projeto precisa ter o mesmo responsável do lançamento (Casal ↔ Casal, "eu" ↔ "eu").
  // Ao trocar o responsável a escolha some sozinha ("Sem projeto") e o vínculo é desfeito.
  const projetosDoEscopo = projetos.filter(
    (p) => p.resp_type === respType && (p.status === "Ativo" || p.id === lancamento?.projeto_id),
  );
  const projetoId = projetosDoEscopo.some((p) => p.id === projetoEscolhido) ? projetoEscolhido : "";
  const erro = semCategoria ? "Selecione uma categoria." : serverError;

  // Parcela nasce sempre "A Pagar" (a action ignora o status), então não entra no resumo.
  const resumo = [
    !data ? "Sem data" : data === hojeSP() ? "Hoje" : fmtDataBR(data),
    ...(parcelado ? [] : [statusPagamento]),
  ].join(" · ");

  function escolherTipo(novo: TipoLancamento) {
    setTipo(novo);
    // A categoria escolhida pode não existir no outro tipo (ex.: supermercado numa Receita).
    if (categoriaSelecionada && !categoriaServeTipo(categoriaSelecionada.nivel1, novo)) {
      setCategoriaId("");
    }
  }

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!categoriaId) {
          setSemCategoria(true);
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
        <div className="card-title" style={{ fontWeight: 700, marginBottom: 14 }}>
          {titulo}
        </div>

        <div className="form-group">
          <div className="tipo-grid">
            <button
              type="button"
              className={`tipo-btn ${tipo === "Despesa" ? "active-despesa" : ""}`}
              onClick={() => escolherTipo("Despesa")}
            >
              💸 Despesa
            </button>
            <button
              type="button"
              className={`tipo-btn ${tipo === "Receita" ? "active-receita" : ""}`}
              onClick={() => escolherTipo("Receita")}
            >
              💵 Receita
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
            defaultValue={lancamento?.descricao}
            required
            maxLength={180}
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="categoria">
            Categoria
          </label>
          <CategoriaPicker
            id="categoria"
            categorias={categoriasDoTipo}
            selecionada={categoriaSelecionada}
            onSelect={(id) => {
              setCategoriaId(id);
              setSemCategoria(false);
            }}
          />
          <input type="hidden" name="categoriaId" value={categoriaId} />
        </div>

        <div className="form-group">
          <label className="form-label">De qual conta saiu?</label>
          <div className="resp-grid">
            <button
              type="button"
              className={`resp-btn ${respType === "member" ? "active-afonso" : ""}`}
              onClick={() => setRespType("member")}
            >
              💳 {eu?.profiles?.display_name ?? "Eu"}
            </button>
            <button
              type="button"
              className={`resp-btn ${respType === "casal" ? "active-casal" : ""}`}
              onClick={() => setRespType("casal")}
            >
              💑 Casal
            </button>
          </div>
          <input type="hidden" name="respType" value={respType} />
        </div>

        {respType === "casal" && membro1 && membro2 && (
          <div className="form-group">
            <label className="form-label">Divisão do casal</label>
            <div className="split-display">
              <span className="split-pill af">
                {membro1.profiles?.display_name} {splitPct}%
              </span>
              <span className="split-pill mr">
                {membro2.profiles?.display_name} {100 - splitPct}%
              </span>
            </div>
            <input
              type="range"
              name="splitPct"
              min={0}
              max={100}
              step={5}
              value={splitPct}
              onChange={(ev) => setSplitPct(Number(ev.target.value))}
            />
          </div>
        )}
        {/* Sem o slider (só uma pessoa na família) o valor segue no envio, em vez de cair no padrão 50. */}
        {respType === "casal" && !(membro1 && membro2) && (
          <input type="hidden" name="splitPct" value={splitPct} />
        )}

        {/* Obrigatória e fora do bloco recolhido (senão todo lançamento o abriria). Pode vir
            pré-selecionada com a última usada, mas sempre destacada e editável. */}
        <div className="form-group">
          <label className="form-label" htmlFor="formaPagamentoId">
            Forma de Pagamento
          </label>
          <select
            id="formaPagamentoId"
            name="formaPagamentoId"
            className={`form-control${formaPreSelecionada ? " pre-selecionado" : ""}`}
            value={formaPagamentoId}
            onChange={(ev) => setFormaEscolhida(ev.target.value)}
            aria-describedby={formaPreSelecionada ? "forma-pagamento-dica" : undefined}
            required
          >
            <option value="">Selecione…</option>
            {formasPagamento.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
          {formaPreSelecionada && (
            <p id="forma-pagamento-dica" className="form-hint pre-selecionado">
              Pré-selecionada: a última que você usou. Confira antes de salvar.
            </p>
          )}
        </div>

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
          <span aria-hidden>{detalhesAbertos ? "▴" : "▾"}</span>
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
            <label className="form-label">
              Cartão / banco <span>(opcional)</span>
            </label>
            <input
              name="conta"
              type="text"
              className="form-control"
              placeholder="Ex: Nubank, Itaú..."
              defaultValue={lancamento?.conta ?? ""}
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
            <label className="form-label">
              Fornecedor <span>(opcional)</span>
            </label>
            <input
              name="fornecedor"
              type="text"
              className="form-control"
              defaultValue={lancamento?.fornecedor ?? ""}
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
              📅 Data de Competência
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
              💳{" "}
              {tipo === "Receita"
                ? "Data de recebimento"
                : parcelado
                  ? "Vencimento da 1ª parcela"
                  : "Data de Pagamento"}{" "}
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
                  ✅ Pago
                </button>
                <button
                  type="button"
                  className={`tipo-btn ${statusPagamento === "A Pagar" ? "active-despesa" : ""}`}
                  onClick={() => setStatusPagamento("A Pagar")}
                >
                  🟡 A Pagar
                </button>
              </div>
            </div>
          )}

          <div className="form-group">
            <label className="form-label">
              Observação <span>(opcional)</span>
            </label>
            <textarea name="obs" className="form-control" rows={2} defaultValue={lancamento?.obs ?? ""} />
          </div>
        </div>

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
