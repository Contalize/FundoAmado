import { ActionForm } from "@/components/ActionForm";
import { editarRecorrente } from "@/app/(app)/orcamento/actions";
import type { Categoria, FormaPagamento, Recorrente } from "@/lib/supabase/types";

interface Props {
  r: Recorrente;
  categorias: Categoria[];
  formas: FormaPagamento[];
  primeiroNome: string;
}

// O responsável não é editável (exclua e recadastre); só a divisão, se for Casal.
export function EditarRecorrente({ r, categorias, formas, primeiroNome }: Props) {
  const p = `rec-${r.id}`;
  return (
    <details style={{ marginTop: 12 }}>
      <summary style={{ fontWeight: 600, fontSize: 12, cursor: "pointer", color: "var(--ink-2)" }}>
        Editar
      </summary>
      <ActionForm action={editarRecorrente.bind(null, r.id)} style={{ marginTop: 12 }}>
        <p style={{ fontSize: 12, color: "var(--ink-3)", margin: "0 0 12px" }}>
          Vale para os próximos lançamentos; os já lançados não mudam.
        </p>
        <div className="form-group">
          <label className="form-label" htmlFor={`${p}-descricao`}>
            Descrição
          </label>
          <input
            id={`${p}-descricao`}
            name="descricao"
            required
            maxLength={80}
            defaultValue={r.descricao}
            className="form-control"
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${p}-valor`}>
            Valor (R$)
          </label>
          <input
            id={`${p}-valor`}
            name="valor"
            type="number"
            min={0.01}
            step="0.01"
            inputMode="decimal"
            required
            defaultValue={r.valor.toFixed(2)}
            className="form-control"
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${p}-dia`}>
            Dia do vencimento
          </label>
          <input
            id={`${p}-dia`}
            name="dia"
            type="number"
            min={1}
            max={31}
            required
            defaultValue={r.dia_vencimento}
            className="form-control"
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${p}-categoria`}>
            Categoria
          </label>
          <select
            id={`${p}-categoria`}
            name="categoriaId"
            required
            defaultValue={r.categoria_id}
            className="form-control"
          >
            {categorias
              .filter((c) => c.nivel1 !== "Receita")
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${p}-forma`}>
            Forma de pagamento
          </label>
          <select
            id={`${p}-forma`}
            name="formaPagamentoId"
            required
            defaultValue={r.forma_pagamento_id}
            className="form-control"
          >
            {formas.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </select>
        </div>
        {r.resp_type === "casal" && (
          <div className="form-group">
            <label className="form-label" htmlFor={`${p}-split`}>
              % de {primeiroNome}
            </label>
            <input
              id={`${p}-split`}
              name="splitPct"
              type="number"
              min={0}
              max={100}
              step="0.01"
              defaultValue={r.split_pct ?? 50}
              className="form-control"
            />
          </div>
        )}
        <div className="form-group">
          <label className="form-label" htmlFor={`${p}-conta`}>
            Conta <span>(opcional)</span>
          </label>
          <input
            id={`${p}-conta`}
            name="conta"
            maxLength={60}
            defaultValue={r.conta ?? ""}
            className="form-control"
          />
        </div>
        <button type="submit" className="btn-submit">
          Salvar alterações
        </button>
      </ActionForm>
    </details>
  );
}
