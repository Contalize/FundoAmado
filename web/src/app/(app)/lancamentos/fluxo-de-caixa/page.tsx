import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, CreditCard, TriangleAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { carregarContas, faturasAteData, todasAsLinhas, unwrap } from "@/lib/consulta";
import { hojeSP, somarDias } from "@/lib/periodo";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { diaDeCaixa, fixosPrevistos, fluxoProjetado, primeiroDiaNegativo, type MovimentoPrevisto } from "@/lib/fluxo";
import { fixoEhDoUsuario, fixosJaCobertos } from "@/lib/fixos";
import { parcelaTexto, totaisDaLista } from "@/lib/lancamentos";
import { AbasExtrato } from "@/components/AbasExtrato";
import { PageHead } from "@/components/PageHead";
import { ValorDoTotal } from "@/components/ValorDoTotal";
import type { Lancamento, Provisao, ReceitaFixa, Recorrente } from "@/lib/supabase/types";

export const metadata: Metadata = { title: "Fluxo de caixa" };

const HORIZONTES = [30, 60, 90];
const ORIGEM: Record<MovimentoPrevisto["origem"], string | null> = {
  lancamento: null,
  fatura: null,
  fixo: "Fixo previsto",
  receita: "Receita fixa prevista",
  provisao: "Provisão",
};

type Aberto = Pick<Lancamento, "id" | "descricao" | "valor" | "tipo" | "data" | "data_pagamento" | "parcela_num" | "parcela_total">;
type FixoDoFluxo = Pick<Recorrente, "id" | "descricao" | "valor" | "dia_vencimento" | "categoria_id" | "resp_type" | "resp_member_id">;

export default async function FluxoDeCaixaPage({ searchParams }: { searchParams: Promise<{ dias?: string }> }) {
  const ctx = await exigirHousehold();
  const { dias: diasUrl } = await searchParams;
  const dias = HORIZONTES.includes(Number(diasUrl)) ? Number(diasUrl) : 30;
  const hoje = hojeSP();
  const ate = somarDias(hoje, dias);
  const de = somarDias(hoje, -30);
  const inicioDoMes = `${hoje.slice(0, 8)}01`;

  const supabase = await createClient();
  const [contas, abertos, faturas, realizados, resFixos, doMes, resPulados, resProvisoes, resReceitasFixas, receitasDoMes] = await Promise.all([
    carregarContas(supabase, ctx.householdId),
    // O que está em aberto e vence até o fim da janela (o atrasado também, de qualquer data). O RLS esconde o individual do parceiro.
    todasAsLinhas<Aberto>((a, b) =>
      supabase
        .from("lancamentos")
        .select("id, descricao, valor, tipo, data, data_pagamento, parcela_num, parcela_total")
        .eq("household_id", ctx.householdId)
        .eq("status_pagamento", "A Pagar")
        .lte("data_pagamento", ate)
        .order("data_pagamento")
        .order("id")
        .range(a, b)
        .returns<Aberto[]>(),
    ),
    faturasAteData(supabase, ctx.householdId, ate),
    // O que já entrou e saiu nos últimos 30 dias (dia de caixa: quando foi pago, não quando foi gasto).
    todasAsLinhas<Pick<Lancamento, "tipo" | "valor" | "data" | "data_pagamento">>((a, b) =>
      supabase
        .from("lancamentos")
        .select("tipo, valor, data, data_pagamento")
        .eq("household_id", ctx.householdId)
        .eq("status_pagamento", "Pago")
        .or(`data_pagamento.gte.${de},and(data_pagamento.is.null,data.gte.${de})`)
        .order("id")
        .range(a, b)
        .returns<Pick<Lancamento, "tipo" | "valor" | "data" | "data_pagamento">[]>(),
    ),
    supabase
      .from("recorrentes")
      .select("id, descricao, valor, dia_vencimento, categoria_id, resp_type, resp_member_id")
      .eq("household_id", ctx.householdId)
      .eq("ativo", true)
      .returns<FixoDoFluxo[]>(),
    // Lançamentos dos meses da janela: dizem quais fixos já viraram lançamento (para não contar o fixo duas vezes).
    todasAsLinhas<Pick<Lancamento, "recorrente_id" | "descricao" | "categoria_id" | "valor" | "data">>((a, b) =>
      supabase
        .from("lancamentos")
        .select("recorrente_id, descricao, categoria_id, valor, data")
        .eq("household_id", ctx.householdId)
        .eq("tipo", "Despesa")
        .gte("data", inicioDoMes)
        .lte("data", ate)
        .order("id")
        .range(a, b)
        .returns<Pick<Lancamento, "recorrente_id" | "descricao" | "categoria_id" | "valor" | "data">[]>(),
    ),
    // Antes da 0011 a tabela não existe: sem ela, nenhum fixo está pulado.
    supabase
      .from("recorrentes_pulados")
      .select("recorrente_id, competencia")
      .eq("household_id", ctx.householdId)
      .gte("competencia", inicioDoMes)
      .returns<{ recorrente_id: string; competencia: string }[]>(),
    supabase
      .from("provisoes")
      .select("id, descricao, valor, data_prevista")
      .eq("household_id", ctx.householdId)
      .eq("status", "Pendente")
      .lte("data_prevista", ate)
      .returns<Pick<Provisao, "id" | "descricao" | "valor" | "data_prevista">[]>(),
    // Salário e outras receitas fixas (0031); antes da migração a tabela não existe e a projeção segue sem elas.
    supabase
      .from("receitas_fixas")
      .select("id, member_id, descricao, valor, dia_recebimento, categoria_id, ultima_competencia")
      .eq("household_id", ctx.householdId)
      .eq("ativo", true)
      .returns<Pick<ReceitaFixa, "id" | "member_id" | "descricao" | "valor" | "dia_recebimento" | "categoria_id" | "ultima_competencia">[]>(),
    // Receitas dos meses da janela: uma "Salário" lançada à mão também cobre a receita fixa.
    todasAsLinhas<Pick<Lancamento, "receita_fixa_id" | "descricao" | "categoria_id" | "valor" | "data">>((a, b) =>
      supabase
        .from("lancamentos")
        .select("receita_fixa_id, descricao, categoria_id, valor, data")
        .eq("household_id", ctx.householdId)
        .eq("tipo", "Receita")
        .gte("data", inicioDoMes)
        .lte("data", ate)
        .order("id")
        .range(a, b)
        .returns<Pick<Lancamento, "receita_fixa_id" | "descricao" | "categoria_id" | "valor" | "data">[]>(),
    ).catch(() => []),
  ]);

  // Saldo de partida: contas que guardam dinheiro de verdade (investimento fica de fora) e que você enxerga.
  const contasDeCaixa = contas.contas.filter((c) => c.tipo !== "investimento" && !c.arquivada);
  const saldoHoje = contasDeCaixa.length > 0 ? contasDeCaixa.reduce((s, c) => s + Math.round(c.saldo * 100), 0) / 100 : null;

  const pulados = new Set((resPulados.error ? [] : (resPulados.data ?? [])).map((p) => `${p.recorrente_id}|${p.competencia.slice(0, 7)}`));
  const fixos = unwrap(resFixos).filter((f) => fixoEhDoUsuario(f, ctx.memberId));
  const lancamentosPorMes = new Map<string, typeof doMes>();
  for (const l of doMes) lancamentosPorMes.set(l.data.slice(0, 7), [...(lancamentosPorMes.get(l.data.slice(0, 7)) ?? []), l]);
  const cobertosPorMes = new Map<string, Set<string>>();
  const ignorarFixo = (id: string, competencia: string) => {
    if (pulados.has(`${id}|${competencia}`)) return true;
    if (!cobertosPorMes.has(competencia)) {
      cobertosPorMes.set(competencia, fixosJaCobertos(fixos, lancamentosPorMes.get(competencia) ?? []));
    }
    return cobertosPorMes.get(competencia)?.has(id) ?? false;
  };

  // Receitas fixas ainda não lançadas no mês (o app só lança 7 dias antes). Coberta = já lançada pelo app (ultima_competencia),
  // ou uma receita parecida lançada à mão.
  const receitasFixas = (resReceitasFixas.error ? [] : (resReceitasFixas.data ?? [])).filter((r) => r.member_id === ctx.memberId);
  const receitasPorMes = new Map<string, typeof receitasDoMes>();
  for (const l of receitasDoMes) receitasPorMes.set(l.data.slice(0, 7), [...(receitasPorMes.get(l.data.slice(0, 7)) ?? []), l]);
  const ignorarReceita = (id: string, competencia: string) => {
    if (receitasFixas.find((r) => r.id === id)?.ultima_competencia === competencia) return true;
    return fixosJaCobertos(
      receitasFixas,
      (receitasPorMes.get(competencia) ?? []).map((l) => ({ ...l, recorrente_id: l.receita_fixa_id ?? null })),
    ).has(id);
  };

  const movimentos: MovimentoPrevisto[] = [
    // Compra no cartão não é saída de caixa: a saída é a fatura, no vencimento.
    ...abertos
      .filter((l) => !faturas.idsDeCartao.has(l.id))
      .map((l): MovimentoPrevisto => {
        const parcela = parcelaTexto(l.parcela_num, l.parcela_total);
        return {
          dia: diaDeCaixa(l),
          valor: l.tipo === "Receita" ? l.valor : -l.valor,
          rotulo: `${l.descricao}${parcela ? ` ${parcela}` : ""}`,
          origem: "lancamento",
        };
      }),
    ...faturas.faturas.map((f): MovimentoPrevisto => ({ dia: f.vencimento, valor: -f.total, rotulo: `Fatura ${f.cartao}`, origem: "fatura" })),
    ...fixosPrevistos(fixos, ignorarFixo, hoje, ate),
    ...fixosPrevistos(
      receitasFixas.map((r) => ({ id: r.id, descricao: r.descricao, valor: r.valor, dia_vencimento: r.dia_recebimento })),
      ignorarReceita,
      hoje,
      ate,
      true,
    ),
    ...(resProvisoes.error ? [] : (resProvisoes.data ?? [])).map(
      (p): MovimentoPrevisto => ({ dia: p.data_prevista, valor: -p.valor, rotulo: p.descricao, origem: "provisao" }),
    ),
  ];

  const fluxo = fluxoProjetado(movimentos, saldoHoje, hoje, dias);
  const negativo = primeiroDiaNegativo(fluxo);
  const entra = fluxo.reduce((s, d) => s + Math.round(d.entradas * 100), 0) / 100;
  const sai = fluxo.reduce((s, d) => s + Math.round(d.saidas * 100), 0) / 100;
  const saldoFinal = saldoHoje === null ? null : (fluxo[fluxo.length - 1]?.saldo ?? saldoHoje);
  const passado = totaisDaLista(realizados.filter((l) => diaDeCaixa(l) >= de && diaDeCaixa(l) <= hoje));
  const rotuloDia = (d: string) => (d === hoje ? `Hoje, ${fmtDataBR(d).slice(0, 5)}` : fmtDataBR(d));
  const sinal = (v: number) => (v > 0 ? "+" : v < 0 ? "-" : "");

  return (
    <>
      <PageHead titulo="Fluxo de caixa" />
      <AbasExtrato atual="fluxo" mes={Number(hoje.slice(5, 7))} ano={Number(hoje.slice(0, 4))} comDivisao={ctx.members.length > 1} />

      <div className="chips" role="navigation" aria-label="Quantos dias à frente" style={{ marginBottom: 12 }}>
        {HORIZONTES.map((n) => (
          <Link key={n} href={`/lancamentos/fluxo-de-caixa?dias=${n}`} className="chip" aria-current={n === dias ? "page" : undefined}>
            Próximos {n} dias
          </Link>
        ))}
      </div>

      <div className="extrato-totais" role="group" aria-label="Resumo do fluxo">
        <div className={saldoHoje !== null && saldoHoje < 0 ? "despesa" : ""}>
          <span>Saldo hoje</span>
          <strong>{saldoHoje === null ? "—" : <ValorDoTotal valor={saldoHoje} />}</strong>
        </div>
        <div className="receita">
          <span>Vai entrar</span>
          <strong>
            <ValorDoTotal valor={entra} />
          </strong>
        </div>
        <div className="despesa">
          <span>Vai sair</span>
          <strong>
            <ValorDoTotal valor={sai} />
          </strong>
        </div>
      </div>

      {saldoFinal !== null && (
        <div className="card">
          <div className="card-title">Saldo daqui a {dias} dias</div>
          <div className="list-amount" style={{ fontSize: 24, color: saldoFinal < 0 ? "var(--red)" : undefined }}>
            {fmtBRL(saldoFinal)}
          </div>
        </div>
      )}

      {negativo && negativo.saldo !== null && (
        <div className="card" role="alert" style={{ borderColor: "var(--red)" }}>
          <div className="card-title" style={{ color: "var(--red)" }}>
            <TriangleAlert size={18} aria-hidden />
            O saldo fica negativo em {fmtDataBR(negativo.dia)}
          </div>
          <p className="list-meta">
            Termina o dia em {fmtBRL(negativo.saldo)}. Dá tempo de adiar uma conta, antecipar um recebimento ou transferir de outra conta.
          </p>
        </div>
      )}

      {saldoHoje === null && (
        <div className="card">
          <p className="list-meta">
            Sem contas cadastradas, mostramos só o que entra e sai. <Link href="/conta/contas">Cadastre suas contas</Link> para ver o saldo dia a dia.
          </p>
        </div>
      )}

      <div className="card">
        <div className="card-title">Últimos 30 dias (já aconteceu)</div>
        <div className="list-row">
          <div className="list-main">Entrou</div>
          <span className="list-amount receita">+{fmtBRL(passado.receitas)}</span>
        </div>
        <div className="list-row">
          <div className="list-main">Saiu</div>
          <span className="list-amount">-{fmtBRL(passado.despesas)}</span>
        </div>
        <div className="list-row">
          <div className="list-main">
            <strong>Resultado</strong>
          </div>
          <span className={`list-amount${passado.saldo >= 0 ? " receita" : ""}`}>
            {sinal(passado.saldo)}
            {fmtBRL(Math.abs(passado.saldo))}
          </span>
        </div>
      </div>

      {fluxo.length === 0 ? (
        <div className="empty">
          <CalendarClock size={40} className="empty-icon" aria-hidden />
          <p>Nada previsto para os próximos {dias} dias.</p>
          <Link href="/lancamentos/novo" className="row-action-btn pago">
            + Lançar uma conta a pagar
          </Link>
        </div>
      ) : (
        <div className="card lista">
          <div className="card-title">O que vem pela frente</div>
          {fluxo.map((d) => (
            <div key={d.dia}>
              <div className={`dia-cab${d.saldo !== null && d.saldo < 0 ? " negativo" : ""}`}>
                <span>{rotuloDia(d.dia)}</span>
                <span>{d.saldo === null ? `${sinal(d.acumulado)}${fmtBRL(Math.abs(d.acumulado))}` : `saldo ${fmtBRL(d.saldo)}`}</span>
              </div>
              {d.itens.map((m, i) => (
                <div key={`${m.origem}-${i}`} className="list-row">
                  <div className="list-main">
                    <div className="list-title">
                      {m.origem === "fatura" && <CreditCard size={14} aria-hidden />} {m.rotulo}
                    </div>
                    {ORIGEM[m.origem] && <div className="list-meta">{ORIGEM[m.origem]}</div>}
                  </div>
                  <span className={`list-amount${m.valor > 0 ? " receita" : ""}`}>
                    {m.valor > 0 ? "+" : "-"}
                    {fmtBRL(Math.abs(m.valor))}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      <p className="form-hint" style={{ margin: "0 4px 16px" }}>
        Como é calculado: parte do saldo das suas contas (sem investimentos) e soma o que está lançado como a pagar ou a
        receber, as faturas dos cartões no vencimento, os fixos ainda não lançados e as provisões pendentes. O que está
        atrasado entra em hoje. Salário e outras receitas só aparecem se estiverem lançados como a receber. Transferência
        entre contas não muda o total.
      </p>
    </>
  );
}
