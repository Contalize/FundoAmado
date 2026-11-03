import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { unwrap } from "@/lib/consulta";
import { formaEhCredito } from "@/lib/cadastros";
import { ActionForm } from "@/components/ActionForm";
import { LinhaCadastro } from "@/components/LinhaCadastro";
import { PageHead } from "@/components/PageHead";
import type { FormaPagamento } from "@/lib/supabase/types";
import { criarForma, excluirForma, renomearForma } from "../cadastros-actions";

export const metadata: Metadata = { title: "Formas de pagamento" };

export default async function FormasPage() {
  const ctx = await exigirHousehold();
  const supabase = await createClient();
  const formas = unwrap(
    await supabase
      .from("formas_pagamento")
      .select("id, household_id, nome")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<FormaPagamento[]>(),
  );

  return (
    <>
      <Link href="/conta" className="voltar">
        <ChevronLeft size={18} aria-hidden /> Conta
      </Link>
      <PageHead titulo="Formas de pagamento" />

      <details className="card">
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova forma de pagamento</summary>
        <ActionForm action={criarForma} resetOnSuccess style={{ marginTop: 14 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="forma-nome">
              Nome
            </label>
            <input id="forma-nome" name="nome" required maxLength={60} className="form-control" placeholder="Ex.: Vale-refeição, Transferência" />
          </div>
          <button type="submit" className="btn-submit">
            Criar forma
          </button>
        </ActionForm>
      </details>

      <div className="card">
        {formas.map((f) => (
          <LinhaCadastro
            key={f.id}
            nome={f.nome}
            detalhe={formaEhCredito(f.nome) ? "Liga o parcelamento no cartão: não pode ser alterada" : undefined}
            protegida={formaEhCredito(f.nome)}
            renomear={renomearForma.bind(null, f.id)}
            excluir={excluirForma.bind(null, f.id)}
          />
        ))}
      </div>
    </>
  );
}
