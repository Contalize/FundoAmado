import { ActionForm } from "@/components/ActionForm";
import { editarRecorrente } from "@/app/(app)/orcamento/actions";
import type { Categoria, FormaPagamento, HouseholdMember, Recorrente } from "@/lib/supabase/types";

interface Props {
  r: Recorrente;
  categorias: Categoria[];
  formas: FormaPagamento[];
  members: HouseholdMember[];
}

// O responsável não é editável (exclua e recadastre). A divisão do casal não é perguntada: segue a que já estava gravada.
export function EditarRecorrente({ r, categorias, formas, members }: Props) {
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
            type="text"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            required
            defaultValue={r.valor.toFixed(2).replace(".", ",")}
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
        {r.resp_type === "casal" && <input type="hidden" name="splitPct" value={r.split_pct ?? 50} />}
        {/* Só no fixo do casal; sem pagador gravado fica "Não definido" (nada é atribuído sozinho). */}
        {r.resp_type === "casal" && members.length > 1 && (
          <div className="form-group">
            <label className="form-label" htmlFor={`${p}-pago-por`}>
              Quem paga
            </label>
            <select id={`${p}-pago-por`} name="pago_por" defaultValue={r.pago_por ?? ""} className="form-control">
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.profiles?.display_name ?? "—"}
                </option>
              ))}
              <option value="">Não definido</option>
            </select>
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
