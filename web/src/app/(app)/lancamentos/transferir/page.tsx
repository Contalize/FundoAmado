import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { carregarContas } from "@/lib/consulta";
import { hojeSP } from "@/lib/periodo";
import { fmtBRL } from "@/lib/format";
import { ActionForm } from "@/components/ActionForm";
import { PageHead } from "@/components/PageHead";
import { criarTransferencia } from "../transferencia-actions";

export const metadata: Metadata = { title: "Transferir entre contas" };

export default async function TransferirPage() {
  const ctx = await exigirHousehold();
  const supabase = await createClient();
  const { disponivel, contas } = await carregarContas(supabase, ctx.householdId);
  const ativas = contas.filter((c) => !c.arquivada);

  return (
    <>
      <Link href="/lancamentos" className="voltar">
        <ChevronLeft size={18} aria-hidden /> Extrato
      </Link>
      <PageHead titulo="Transferir entre contas" />

      {!disponivel || ativas.length < 2 ? (
        <div className="card">
          <p className="list-meta">
            {disponivel
              ? "Para transferir, cadastre pelo menos duas contas."
              : "Contas e saldos ainda não estão ativos neste banco: falta aplicar a migration 0008 (veja o README)."}
          </p>
          {disponivel && (
            <Link href="/conta/contas" className="row-action-btn pago">
              Cadastrar contas
            </Link>
          )}
        </div>
      ) : (
        <ActionForm action={criarTransferencia} className="form-estreito">
          <div className="card">
            <div className="form-group">
              <label className="form-label" htmlFor="tr-origem">
                De
              </label>
              <select id="tr-origem" name="origem" className="form-control" defaultValue={ativas[0].id}>
                {ativas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome} · {fmtBRL(c.saldo)}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="tr-destino">
                Para
              </label>
              <select id="tr-destino" name="destino" className="form-control" defaultValue={ativas[1].id}>
                {ativas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome} · {fmtBRL(c.saldo)}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="tr-valor">
                Valor (R$)
              </label>
              <input
                id="tr-valor"
                name="valor"
                type="number"
                min="0.01"
                step="0.01"
                inputMode="decimal"
                className="form-control input-value"
                placeholder="0,00"
                autoFocus
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="tr-data">
                Data
              </label>
              <input id="tr-data" name="data" type="date" defaultValue={hojeSP()} className="form-control" required />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="tr-descricao">
                Descrição <span>(opcional)</span>
              </label>
              <input id="tr-descricao" name="descricao" maxLength={120} className="form-control" placeholder="Transferência" />
            </div>
            <p className="form-hint">Transferir não é despesa nem receita: só move o saldo de uma conta para a outra.</p>
          </div>
          <div className="form-actions">
            <button type="submit" className="btn-submit">
              Transferir
            </button>
          </div>
        </ActionForm>
      )}
    </>
  );
}
