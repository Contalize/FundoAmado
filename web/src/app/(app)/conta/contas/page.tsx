import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeftRight, ChevronLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { carregarCartoes, carregarContas } from "@/lib/consulta";
import { TIPOS_CONTA, nomeDoTipoConta, somarSaldos } from "@/lib/contas";
import { fmtBRL } from "@/lib/format";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { Monograma } from "@/components/Monograma";
import { PageHead } from "@/components/PageHead";
import type { Conta } from "@/lib/supabase/types";
import { arquivarConta, criarConta, editarConta, excluirConta } from "../contas-actions";

export const metadata: Metadata = { title: "Contas e saldos" };

// Cheque especial (0028), opcional e só para conta corrente: o Início avisa quando a conta fica negativa.
function CamposChequeEspecial({ prefixo, conta }: { prefixo: string; conta?: Conta }) {
  return (
    <div style={{ display: "flex", gap: 10 }}>
      <div className="form-group" style={{ flex: 1 }}>
        <label className="form-label" htmlFor={`cheque-${prefixo}`}>
          Cheque especial (R$) <span>(opcional)</span>
        </label>
        <input
          id={`cheque-${prefixo}`}
          name="limiteCheque"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          defaultValue={conta?.limite_cheque_especial != null ? Number(conta.limite_cheque_especial).toFixed(2).replace(".", ",") : ""}
          className="form-control"
        />
      </div>
      <div className="form-group" style={{ flex: 1 }}>
        <label className="form-label" htmlFor={`dias-${prefixo}`}>
          Dias sem juros/mês <span>(opcional)</span>
        </label>
        <input
          id={`dias-${prefixo}`}
          name="diasSemJuros"
          type="number"
          min={0}
          max={31}
          inputMode="numeric"
          defaultValue={conta?.dias_sem_juros ?? ""}
          className="form-control"
        />
      </div>
    </div>
  );
}

export default async function ContasPage() {
  const ctx = await exigirHousehold();
  const supabase = await createClient();
  const [{ disponivel, contas }, { disponivel: comCheque }] = await Promise.all([
    carregarContas(supabase, ctx.householdId),
    // A 0028 traz cartões e o cheque especial juntos: sem ela, os campos do cheque especial não aparecem.
    carregarCartoes(supabase, ctx.householdId),
  ]);

  const ativas = contas.filter((c) => !c.arquivada);
  const arquivadas = contas.filter((c) => c.arquivada);
  const escopo = (c: (typeof contas)[number]) => (c.resp_type === "casal" ? ctx.householdName : "Só minha");

  return (
    <>
      <Link href="/conta" className="voltar">
        <ChevronLeft size={18} aria-hidden /> Conta
      </Link>
      <PageHead titulo="Contas e saldos" />

      {!disponivel ? (
        <div className="card">
          <p className="list-meta">
            Contas e saldos ainda não estão ativos neste banco: falta aplicar a migration 0008 (veja o README).
          </p>
        </div>
      ) : (
        <>
          {ativas.length > 0 && (
            <div className="card resumo">
              <div className="resumo-principal">
                <div className="resumo-label">Saldo total</div>
                <div className={`resumo-valor${somarSaldos(ativas) < 0 ? " negativo" : ""}`}>
                  {fmtBRL(somarSaldos(ativas))}
                </div>
                <div className="resumo-sub">Soma das contas ativas que você enxerga.</div>
              </div>
            </div>
          )}

          <details className="card" open={ativas.length === 0}>
            <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova conta</summary>
            <ActionForm action={criarConta} resetOnSuccess style={{ marginTop: 14 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="conta-nome">
                  Nome
                </label>
                <input id="conta-nome" name="nome" required maxLength={60} className="form-control" placeholder="Ex.: Nubank, Carteira" />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="conta-tipo">
                  Tipo
                </label>
                <select id="conta-tipo" name="tipo" className="form-control" defaultValue="corrente">
                  {TIPOS_CONTA.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome}
                    </option>
                  ))}
                </select>
              </div>
              {ctx.members.length > 1 && (
                <div className="form-group">
                  <label className="form-label" htmlFor="conta-escopo">
                    De quem é
                  </label>
                  <select id="conta-escopo" name="escopo" className="form-control" defaultValue="member">
                    <option value="member">Só minha</option>
                    <option value="casal">{ctx.householdName}</option>
                  </select>
                  <p className="form-hint">
                    Conta da família todos veem e só recebe lançamentos da família; a sua, só você vê. Depois de criada, isto
                    não muda.
                  </p>
                </div>
              )}
              <div className="form-group">
                <label className="form-label" htmlFor="conta-saldo">
                  Saldo hoje (R$)
                </label>
                <input
                  id="conta-saldo"
                  name="saldo"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  defaultValue="0"
                  className="form-control"
                />
                <p className="form-hint">O que a conta tem agora. Os lançamentos pagos e as transferências somam a partir daí.</p>
              </div>
              {comCheque && <CamposChequeEspecial prefixo="nova" />}
              <button type="submit" className="btn-submit">
                Criar conta
              </button>
            </ActionForm>
          </details>

          {ativas.length > 1 && (
            <Link href="/lancamentos/transferir" className="row-action-btn pago">
              <ArrowLeftRight size={16} aria-hidden /> Transferir entre contas
            </Link>
          )}

          {ativas.map((c) => (
            <div className="card" key={c.id}>
              <div className="list-row">
                <div className="list-main">
                  <div className="list-title">
                    <Monograma nome={c.nome} />
                    {c.nome}
                  </div>
                  <div className="list-meta">
                    {nomeDoTipoConta(c.tipo)} · {escopo(c)}
                  </div>
                </div>
                <span className={`list-amount${c.saldo < 0 ? " atrasada" : ""}`}>{fmtBRL(c.saldo)}</span>
              </div>
              {c.tipo === "corrente" && (c.limite_cheque_especial || c.saldo < 0) && (
                <p className="list-meta" style={{ marginTop: 4 }}>
                  {c.saldo < 0 ? `No cheque especial: usando ${fmtBRL(-c.saldo)}` : "Cheque especial"}
                  {c.limite_cheque_especial ? ` · limite ${fmtBRL(Number(c.limite_cheque_especial))}` : ""}
                  {c.dias_sem_juros != null ? ` · ${c.dias_sem_juros} ${c.dias_sem_juros === 1 ? "dia" : "dias"} sem juros por mês` : ""}
                </p>
              )}
              <details>
                <summary style={{ fontSize: 13, cursor: "pointer", marginTop: 8 }}>Editar</summary>
                <ActionForm action={editarConta.bind(null, c.id)} style={{ marginTop: 12 }}>
                  <div className="form-group">
                    <label className="form-label" htmlFor={`nome-${c.id}`}>
                      Nome
                    </label>
                    <input id={`nome-${c.id}`} name="nome" defaultValue={c.nome} required maxLength={60} className="form-control" />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor={`saldo-${c.id}`}>
                      Saldo atual (R$)
                    </label>
                    <input
                      id={`saldo-${c.id}`}
                      name="saldo"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0,00"
                      defaultValue={c.saldo.toFixed(2).replace(".", ",")}
                      className="form-control"
                    />
                    {/* O que a tela mostrava: só um valor diferente deste acerta o saldo. */}
                    <input type="hidden" name="saldoOriginal" value={c.saldo.toFixed(2).replace(".", ",")} />
                    <p className="form-hint">
                      Só mude se o banco mostrar outro valor: o app acerta o saldo inicial por baixo.
                    </p>
                  </div>
                  {comCheque && c.tipo === "corrente" && <CamposChequeEspecial prefixo={c.id} conta={c} />}
                  <button type="submit" className="btn-submit">
                    Salvar
                  </button>
                </ActionForm>
                <div className="lote">
                  <ActionButton label="Arquivar" okMsg="Conta arquivada." action={arquivarConta.bind(null, c.id, true)} />
                  <ActionButton
                    label="Excluir"
                    className="row-action-btn excluir"
                    confirmMsg={`Excluir “${c.nome}”?`}
                    action={excluirConta.bind(null, c.id)}
                  />
                </div>
              </details>
            </div>
          ))}

          {arquivadas.length > 0 && (
            <details className="card">
              <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>
                Arquivadas ({arquivadas.length})
              </summary>
              {arquivadas.map((c) => (
                <div className="list-row" key={c.id}>
                  <div className="list-main">
                    <div className="list-title">
                      <Monograma nome={c.nome} />
                      {c.nome}
                    </div>
                    <div className="list-meta">
                      {nomeDoTipoConta(c.tipo)} · {escopo(c)} · {fmtBRL(c.saldo)}
                    </div>
                  </div>
                  <ActionButton label="Reativar" okMsg="Conta reativada." action={arquivarConta.bind(null, c.id, false)} />
                </div>
              ))}
            </details>
          )}
        </>
      )}
    </>
  );
}
