import { createClient } from "@/lib/supabase/server";
import type { HouseholdContext } from "@/lib/household";
import { ausenteNoBanco } from "@/lib/consulta";
import { fmtBRL } from "@/lib/format";
import { ehCredito } from "@/lib/lancamentos";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { criarReceitaFixa, excluirReceitaFixa } from "@/app/(app)/orcamento/receitas-fixas-actions";
import type { Categoria, FormaPagamento, ReceitaFixa } from "@/lib/supabase/types";

// Salário e outras entradas que se repetem todo mês (0031). São sempre de quem cadastra. Entram sozinhas como "A receber"
// uma semana antes do dia e aparecem no fluxo de caixa; quem confirma que o dinheiro caiu é a pessoa ("Marcar recebido").
// Antes da 0031 a tabela não existe e o cartão nem aparece.
export async function ReceitasFixas({ ctx }: { ctx: HouseholdContext }) {
  const supabase = await createClient();
  const [resFixas, resCategorias, resFormas] = await Promise.all([
    supabase
      .from("receitas_fixas")
      .select("*")
      .eq("household_id", ctx.householdId)
      .order("dia_recebimento")
      .returns<ReceitaFixa[]>(),
    supabase
      .from("categorias")
      .select("id, household_id, nome, nivel1, nivel2")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<Categoria[]>(),
    supabase
      .from("formas_pagamento")
      .select("id, household_id, nome")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<FormaPagamento[]>(),
  ]);
  if (resFixas.error) {
    if (ausenteNoBanco(resFixas.error)) return null;
    throw new Error(resFixas.error.message);
  }

  // Só as de receita: CDB, FII e Poupança (grupo Investimento) servem ao lançamento de resgate, não ao salário que se repete.
  const categorias = (resCategorias.data ?? []).filter((c) => c.nivel1 === "Receita");
  // Receita não cai em Crédito.
  const formas = (resFormas.data ?? []).filter((f) => !ehCredito(f.nome));
  const nomeCategoria = new Map((resCategorias.data ?? []).map((c) => [c.id, c.nome]));
  const lista = resFixas.data ?? [];

  return (
    <>
      <div className="card">
        <div className="card-title">Receitas fixas</div>
        <p className="list-meta">
          Salário e o que entra todo mês. Só você vê. Entram como &ldquo;a receber&rdquo; uma semana antes do dia e
          contam na previsão do fluxo de caixa.
        </p>
        {lista.length === 0 ? (
          <p className="list-meta">Nenhuma receita fixa ainda.</p>
        ) : (
          lista.map((r) => (
            <div key={r.id} className="list-row">
              <div className="list-main">
                <div className="list-title">{r.descricao}</div>
                <div className="list-meta">
                  Dia {r.dia_recebimento} · {nomeCategoria.get(r.categoria_id) ?? "—"}
                </div>
              </div>
              <span className="list-amount receita">+{fmtBRL(r.valor)}</span>
              <ActionButton
                className="row-action-btn excluir"
                label="Excluir"
                confirmMsg="Parar de lançar esta receita? Os lançamentos já feitos são mantidos."
                action={excluirReceitaFixa.bind(null, r.id)}
              />
            </div>
          ))
        )}
      </div>

      <details className="card">
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova receita fixa</summary>
        <ActionForm action={criarReceitaFixa} resetOnSuccess style={{ marginTop: 14 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="rf-descricao">
              Descrição
            </label>
            <input id="rf-descricao" name="descricao" required maxLength={80} className="form-control" placeholder="Ex: Salário" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rf-valor">
              Valor (R$)
            </label>
            <input
              id="rf-valor"
              name="valor"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              required
              className="form-control"
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rf-dia">
              Dia em que cai
            </label>
            <input id="rf-dia" name="dia" type="number" min={1} max={31} required className="form-control" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rf-categoria">
              Categoria
            </label>
            <select id="rf-categoria" name="categoriaId" required className="form-control" defaultValue="">
              <option value="" disabled>
                Selecione
              </option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="rf-forma">
              Forma de recebimento
            </label>
            <select id="rf-forma" name="formaPagamentoId" required className="form-control" defaultValue="">
              <option value="" disabled>
                Selecione
              </option>
              {formas.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn-submit">
            Salvar receita fixa
          </button>
        </ActionForm>
      </details>
    </>
  );
}
