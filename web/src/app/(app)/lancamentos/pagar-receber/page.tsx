import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, CreditCard, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { faturasAteData, todasAsLinhas, unwrap, type FaturaProxima } from "@/lib/consulta";
import { hojeSP, periodoAtual, somarDias } from "@/lib/periodo";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { agruparPorFaixa, diaDeCaixa, type FaixaId } from "@/lib/fluxo";
import { parcelaTexto } from "@/lib/lancamentos";
import { AbasExtrato } from "@/components/AbasExtrato";
import { PageHead } from "@/components/PageHead";
import { LancamentoActions } from "@/components/lancamentos/LancamentoActions";
import { PagarEmLote } from "@/components/lancamentos/PagarEmLote";
import type { Categoria, Lancamento } from "@/lib/supabase/types";

export const metadata: Metadata = { title: "A pagar e a receber" };

const JANELA_DIAS = 30;
const TITULO_DA_FAIXA: Record<FaixaId, string> = {
  vencidas: "Atrasadas",
  hoje: "Hoje",
  "7dias": "Próximos 7 dias",
  "30dias": "De 8 a 30 dias",
};

// Uma linha da lista: um lançamento em aberto ou a fatura de um cartão (paga-se a fatura inteira, não cada compra).
type Linha = { tipo: "lancamento"; l: Lancamento } | { tipo: "fatura"; f: FaturaProxima };

export default async function PagarReceberPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const ctx = await exigirHousehold();
  const { aba: abaUrl } = await searchParams;
  const aba = abaUrl === "receber" ? "receber" : "pagar";
  const hoje = hojeSP();
  const ate = somarDias(hoje, JANELA_DIAS);
  const atual = periodoAtual();

  const supabase = await createClient();
  const [abertos, resCategorias, faturas] = await Promise.all([
    // Tudo o que está em aberto e vence até 30 dias (inclui o atrasado, de qualquer data). O RLS já esconde o individual do parceiro.
    todasAsLinhas<Lancamento>((de, fim) =>
      supabase
        .from("lancamentos")
        .select("*")
        .eq("household_id", ctx.householdId)
        .eq("status_pagamento", "A Pagar")
        .lte("data_pagamento", ate)
        .order("data_pagamento")
        .order("id")
        .range(de, fim)
        .returns<Lancamento[]>(),
    ),
    supabase
      .from("categorias")
      .select("id, household_id, nome, nivel1, nivel2")
      .eq("household_id", ctx.householdId)
      .returns<Categoria[]>(),
    faturasAteData(supabase, ctx.householdId, ate),
  ]);

  const categoriaPorId = new Map(unwrap(resCategorias).map((c) => [c.id, c.nome]));
  const membroPorId = new Map(ctx.members.map((m) => [m.id, m.profiles?.display_name ?? "—"]));
  const nomeResponsavel = (l: Lancamento) =>
    l.resp_type === "casal" ? ctx.householdName : (membroPorId.get(l.resp_member_id ?? "") ?? "—");

  // Compra no cartão sai da lista (entra pela fatura, uma linha por cartão e vencimento).
  const doTipo = (tipo: "Despesa" | "Receita"): Linha[] => [
    ...abertos
      .filter((l) => l.tipo === tipo && !faturas.idsDeCartao.has(l.id))
      .map((l): Linha => ({ tipo: "lancamento", l })),
    ...(tipo === "Despesa" ? faturas.faturas.map((f): Linha => ({ tipo: "fatura", f })) : []),
  ];
  const diaDaLinha = (x: Linha) => (x.tipo === "fatura" ? x.f.vencimento : diaDeCaixa(x.l));
  const valorDaLinha = (x: Linha) => (x.tipo === "fatura" ? x.f.total : x.l.valor);
  const faixasDe = (tipo: "Despesa" | "Receita") => agruparPorFaixa(doTipo(tipo), hoje, diaDaLinha, valorDaLinha);

  const faixasPagar = faixasDe("Despesa");
  const faixasReceber = faixasDe("Receita");
  const somaFaixas = (lista: typeof faixasPagar) => lista.reduce((s, f) => s + Math.round(f.total * 100), 0) / 100;
  const receita = aba === "receber";
  const faixas = receita ? faixasReceber : faixasPagar;
  const vazio = faixas.every((f) => f.itens.length === 0);

  function linha(x: Linha) {
    if (x.tipo === "fatura") {
      const { f } = x;
      const atrasada = f.vencimento < hoje;
      return (
        <div key={`${f.cartaoId}-${f.vencimento}`} className="list-row venc">
          <div className="list-main">
            <div className="list-title">
              <CreditCard size={14} aria-hidden /> Fatura {f.cartao}
            </div>
            <div className="list-meta">
              {atrasada && <span className="tag-atrasada">Atrasada</span>}
              {f.vencimento === hoje ? "Hoje" : fmtDataBR(f.vencimento)}
            </div>
          </div>
          <div className="list-side">
            <span className={`list-amount${atrasada ? " atrasada" : ""}`}>{fmtBRL(f.total)}</span>
            <Link href="/cartoes" className="row-action-btn pago">
              Pagar fatura
            </Link>
          </div>
        </div>
      );
    }
    const { l } = x;
    const dia = diaDeCaixa(l);
    const parcela = parcelaTexto(l.parcela_num, l.parcela_total);
    return (
      <div className="lanc-row" key={l.id}>
        <div className="list-main">
          <div className="list-title">
            {l.descricao}
            {parcela && <span className="parcela"> {parcela}</span>}
          </div>
          <div className="list-meta">
            {dia < hoje && <span className="tag-atrasada">Atrasada</span>}
            {[dia === hoje ? "Hoje" : fmtDataBR(dia), categoriaPorId.get(l.categoria_id), nomeResponsavel(l)]
              .filter(Boolean)
              .join(" · ")}
          </div>
        </div>
        <div className="lanc-side">
          <div className={`list-amount${receita ? " receita" : ""}`}>
            {receita ? "+" : "-"}
            {fmtBRL(l.valor)}
          </div>
        </div>
        <LancamentoActions
          id={l.id}
          statusPagamento={l.status_pagamento}
          receita={receita}
          householdId={ctx.householdId}
          temAnexo={!!l.anexo_path}
          descricao={`${l.descricao}${parcela ? ` ${parcela}` : ""}`}
          valor={fmtBRL(l.valor)}
          data={fmtDataBR(l.data)}
        />
      </div>
    );
  }

  return (
    <>
      <PageHead titulo="A pagar e a receber" />
      <AbasExtrato atual="pagar-receber" mes={atual.mes} ano={atual.ano} comDivisao={ctx.members.length > 1} />

      <div className="chips" role="navigation" aria-label="Pagar ou receber" style={{ marginBottom: 12 }}>
        <Link href="/lancamentos/pagar-receber" className="chip" aria-current={receita ? undefined : "page"}>
          A pagar · {fmtBRL(somaFaixas(faixasPagar))}
        </Link>
        <Link href="/lancamentos/pagar-receber?aba=receber" className="chip" aria-current={receita ? "page" : undefined}>
          A receber · {fmtBRL(somaFaixas(faixasReceber))}
        </Link>
      </div>

      {vazio ? (
        <div className="empty">
          {receita ? <Wallet size={40} className="empty-icon" aria-hidden /> : <CircleCheck size={40} className="empty-icon" aria-hidden />}
          <p>
            {receita
              ? `Nada a receber nos próximos ${JANELA_DIAS} dias.`
              : `Nada a pagar nos próximos ${JANELA_DIAS} dias.`}
          </p>
          <Link href={`/lancamentos/novo?status=A%20Pagar${receita ? "&tipo=Receita" : ""}`} className="row-action-btn pago">
            + {receita ? "Lançar receita a receber" : "Lançar conta a pagar"}
          </Link>
        </div>
      ) : (
        faixas
          .filter((f) => f.itens.length > 0)
          .map((f) => {
            const lancamentos = f.itens.flatMap((x) => (x.tipo === "lancamento" ? [x.l] : []));
            const totalLote = lancamentos.reduce((s, l) => s + Math.round(l.valor * 100), 0) / 100;
            return (
              <div className="card lista" key={f.id}>
                <div className="card-title">
                  {TITULO_DA_FAIXA[f.id]}
                  <span className="card-title-extra">
                    {f.itens.length} · {fmtBRL(f.total)}
                  </span>
                </div>
                {f.itens.map(linha)}
                {lancamentos.length > 1 && (
                  <div className="lote">
                    <PagarEmLote
                      ids={lancamentos.map((l) => l.id)}
                      total={totalLote}
                      rotulo={receita ? "Marcar como recebidas" : "Marcar como pagas"}
                      receita={receita}
                    />
                  </div>
                )}
              </div>
            );
          })
      )}
    </>
  );
}
