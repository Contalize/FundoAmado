"use client";

import { useActionState, useMemo, useState } from "react";
import type {
  Categoria,
  FormaPagamento,
  HouseholdMember,
  Lancamento,
  ResponsavelTipo,
  StatusPagamento,
  TipoLancamento,
} from "@/lib/supabase/types";
import type { LancamentoActionState } from "@/app/(app)/lancamentos/actions";

interface Props {
  categorias: Categoria[];
  formasPagamento: FormaPagamento[];
  members: HouseholdMember[];
  action: (state: LancamentoActionState, formData: FormData) => Promise<LancamentoActionState>;
  lancamento?: Lancamento;
  submitLabel: string;
  titulo: string;
}

const initialState: LancamentoActionState = { error: null };
const PARCELAS_OPCOES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24, 36, 48];

function hoje(): string {
  return new Date().toISOString().slice(0, 10);
}

export function LancamentoForm({
  categorias,
  formasPagamento,
  members,
  action,
  lancamento,
  submitLabel,
  titulo,
}: Props) {
  const [state, formAction, pending] = useActionState(action, initialState);

  const [tipo, setTipo] = useState<TipoLancamento>(lancamento?.tipo ?? "Despesa");
  const [respType, setRespType] = useState<ResponsavelTipo>(lancamento?.resp_type ?? "member");
  const [respMemberId, setRespMemberId] = useState(
    lancamento?.resp_member_id ?? members[0]?.id ?? "",
  );
  const [splitPct, setSplitPct] = useState(lancamento?.split_pct ?? 50);
  const [formaPagamentoId, setFormaPagamentoId] = useState(
    lancamento?.forma_pagamento_id ?? formasPagamento[0]?.id ?? "",
  );
  const [statusPagamento, setStatusPagamento] = useState<StatusPagamento>(
    lancamento?.status_pagamento ?? "Pago",
  );
  const [categoriaId, setCategoriaId] = useState(lancamento?.categoria_id ?? "");
  const [busca, setBusca] = useState("");

  const formaSelecionada = formasPagamento.find((f) => f.id === formaPagamentoId);
  const isCredito = (formaSelecionada?.nome ?? "").toLowerCase().includes("crédito");

  const categoriasFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return categorias;
    return categorias.filter((c) => c.nome.toLowerCase().includes(termo));
  }, [categorias, busca]);

  const categoriasPorNivel1 = useMemo(() => {
    const grupos = new Map<string, Categoria[]>();
    for (const c of categoriasFiltradas) {
      const lista = grupos.get(c.nivel1) ?? [];
      lista.push(c);
      grupos.set(c.nivel1, lista);
    }
    return grupos;
  }, [categoriasFiltradas]);

  const categoriaSelecionada = categorias.find((c) => c.id === categoriaId);
  const membro1 = members[0];
  const membro2 = members[1];

  return (
    <form action={formAction}>
      <div className="card">
        <div className="card-title" style={{ fontWeight: 700, marginBottom: 14 }}>
          {titulo}
        </div>

        <div className="form-group">
          <div className="tipo-grid">
            <button
              type="button"
              className={`tipo-btn ${tipo === "Despesa" ? "active-despesa" : ""}`}
              onClick={() => setTipo("Despesa")}
            >
              💸 Despesa
            </button>
            <button
              type="button"
              className={`tipo-btn ${tipo === "Receita" ? "active-receita" : ""}`}
              onClick={() => setTipo("Receita")}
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
            defaultValue={lancamento?.valor}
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
          <label className="form-label" htmlFor="categoriaBusca">
            Categoria
          </label>
          <input
            id="categoriaBusca"
            type="text"
            className="form-control"
            placeholder={categoriaSelecionada ? categoriaSelecionada.nome : "Buscar categoria..."}
            value={busca}
            onChange={(ev) => setBusca(ev.target.value)}
          />
          <div className="cat-list">
            {[...categoriasPorNivel1.entries()].map(([nivel1, itens]) => (
              <div key={nivel1}>
                <div className="cat-group-label">{nivel1}</div>
                {itens.map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    className={`cat-item ${categoriaId === c.id ? "active" : ""}`}
                    onClick={() => setCategoriaId(c.id)}
                  >
                    {c.nome}
                  </button>
                ))}
              </div>
            ))}
            {categoriasFiltradas.length === 0 && (
              <div className="cat-group-label">Nenhuma categoria encontrada</div>
            )}
          </div>
          <input type="hidden" name="categoriaId" value={categoriaId} required />
        </div>

        <div className="form-group">
          <label className="form-label">De qual conta saiu?</label>
          <div className="resp-grid">
            {members.map((m) => (
              <button
                type="button"
                key={m.id}
                className={`resp-btn ${respType === "member" && respMemberId === m.id ? "active-afonso" : ""}`}
                onClick={() => {
                  setRespType("member");
                  setRespMemberId(m.id);
                }}
              >
                💳 {m.profiles?.display_name ?? "Membro"}
              </button>
            ))}
            <button
              type="button"
              className={`resp-btn ${respType === "casal" ? "active-casal" : ""}`}
              onClick={() => setRespType("casal")}
            >
              💑 Casal
            </button>
          </div>
          <input type="hidden" name="respType" value={respType} />
          <input type="hidden" name="respMemberId" value={respType === "member" ? respMemberId : ""} />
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

        <div className="form-group">
          <label className="form-label">
            Cartão / Conta <span>(opcional)</span>
          </label>
          <input
            name="conta"
            type="text"
            className="form-control"
            placeholder="Ex: Nubank, Itaú..."
            defaultValue={lancamento?.conta ?? ""}
          />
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
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="data">
            📅 Data de Competência
          </label>
          <input
            id="data"
            name="data"
            type="date"
            className="form-control"
            defaultValue={lancamento?.data ?? hoje()}
            required
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="formaPagamentoId">
            Forma de Pagamento
          </label>
          <select
            id="formaPagamentoId"
            name="formaPagamentoId"
            className="form-control"
            value={formaPagamentoId}
            onChange={(ev) => setFormaPagamentoId(ev.target.value)}
          >
            {formasPagamento.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
        </div>

        {isCredito && !lancamento && (
          <div className="form-group">
            <label className="form-label" htmlFor="parcelas">
              Número de Parcelas
            </label>
            <select id="parcelas" name="parcelas" className="form-control" defaultValue={1}>
              {PARCELAS_OPCOES.map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "1x (à vista no crédito)" : `${n}x`}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="form-group">
          <label className="form-label" htmlFor="dataPagamento">
            💳 Data de Pagamento <span>(opcional)</span>
          </label>
          <input
            id="dataPagamento"
            name="dataPagamento"
            type="date"
            className="form-control"
            defaultValue={lancamento?.data_pagamento ?? ""}
          />
        </div>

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
          <input type="hidden" name="statusPagamento" value={statusPagamento} />
        </div>

        <div className="form-group">
          <label className="form-label">
            Observação <span>(opcional)</span>
          </label>
          <input name="obs" type="text" className="form-control" defaultValue={lancamento?.obs ?? ""} />
        </div>

        {state.error && (
          <p className="login-error" role="alert">
            {state.error}
          </p>
        )}

        <button type="submit" className="btn-submit" disabled={pending}>
          {pending ? "Salvando..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
