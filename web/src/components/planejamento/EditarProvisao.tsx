import { ActionForm } from "@/components/ActionForm";
import { editarProvisao } from "@/app/(app)/orcamento/actions";
import type { Categoria, Provisao } from "@/lib/supabase/types";

interface Props {
  p: Provisao;
  categorias: Categoria[];
  primeiroNome: string;
}

// O responsável não é editável (exclua e recadastre); só a divisão, se for Casal.
export function EditarProvisao({ p, categorias, primeiroNome }: Props) {
  const id = `prov-${p.id}`;
  return (
    <details style={{ marginTop: 12 }}>
      <summary style={{ fontWeight: 600, fontSize: 12, cursor: "pointer", color: "var(--ink-2)" }}>
        Editar
      </summary>
      <ActionForm action={editarProvisao.bind(null, p.id)} style={{ marginTop: 12 }}>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-descricao`}>
            Descrição
          </label>
          <input
            id={`${id}-descricao`}
            name="descricao"
            required
            maxLength={80}
            defaultValue={p.descricao}
            className="form-control"
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-valor`}>
            Valor (R$)
          </label>
          <input
            id={`${id}-valor`}
            name="valor"
            type="number"
            min={0.01}
            step="0.01"
            inputMode="decimal"
            required
            defaultValue={p.valor.toFixed(2)}
            className="form-control"
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-data`}>
            Data prevista
          </label>
          <input
            id={`${id}-data`}
            name="dataPrevista"
            type="date"
            required
            defaultValue={p.data_prevista}
            className="form-control"
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-categoria`}>
            Categoria <span>(opcional)</span>
          </label>
          <select
            id={`${id}-categoria`}
            name="categoriaId"
            defaultValue={p.categoria_id ?? ""}
            className="form-control"
          >
            <option value="">Sem categoria</option>
            {categorias
              .filter((c) => c.nivel1 !== "Receita")
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
          </select>
        </div>
        {p.resp_type === "casal" && (
          <div className="form-group">
            <label className="form-label" htmlFor={`${id}-split`}>
              % de {primeiroNome}
            </label>
            <input
              id={`${id}-split`}
              name="splitPct"
              type="number"
              min={0}
              max={100}
              step="0.01"
              defaultValue={p.split_pct ?? 50}
              className="form-control"
            />
          </div>
        )}
        <div className="form-group">
          <label className="form-label" htmlFor={`${id}-obs`}>
            Observação <span>(opcional)</span>
          </label>
          <input
            id={`${id}-obs`}
            name="obs"
            maxLength={120}
            defaultValue={p.obs ?? ""}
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
