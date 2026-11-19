import type { Metadata } from "next";
import Link from "next/link";
import { Scale } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { ausenteNoBanco, todasAsLinhas, unwrap } from "@/lib/consulta";
import { rangeDoMes, periodoAtual, mesDaUrl, anoDaUrl } from "@/lib/periodo";
import { calcularDivisao, gastosSeusComCaraDeCasal, type AcertoDivisao, type DespesaDivisao } from "@/lib/divisao";
import { AbasExtrato } from "@/components/AbasExtrato";
import { MonthSelector } from "@/components/MonthSelector";
import { PageHead } from "@/components/PageHead";
import { PainelDivisao } from "@/components/lancamentos/PainelDivisao";
import type { Categoria, Recorrente } from "@/lib/supabase/types";

export const metadata: Metadata = { title: "Divisão da casa" };

// Só o que a conta usa; nada de conta/cartão (R8: a divisão não expõe de onde saiu o dinheiro).
const COLUNAS = "id, data, descricao, valor, categoria_id, pago_por, resp_type, tipo, status_pagamento";

export default async function DivisaoCasalPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; ano?: string }>;
}) {
  const ctx = await exigirHousehold();
  const sp = await searchParams;
  const atualPeriodo = periodoAtual();
  const mes = mesDaUrl(sp.mes, atualPeriodo.mes);
  const ano = anoDaUrl(sp.ano, atualPeriodo.ano);

  const cabecalho = (
    <>
      <PageHead titulo="Divisão da casa">
        <MonthSelector mes={mes} ano={ano} />
      </PageHead>
      <AbasExtrato atual="divisao" mes={mes} ano={ano} />
    </>
  );

  // Sozinho na família não há o que dividir: o caminho é chamar a outra pessoa.
  if (ctx.members.length < 2) {
    return (
      <>
        {cabecalho}
        <div className="card empty">
          <Scale size={40} className="empty-icon" aria-hidden />
          <p>
            Até agora só 1 conta entrou em <strong>{ctx.householdName}</strong>. A divisão da casa mostra quem pagou o
            quê e a parte de cada um assim que a outra pessoa aceitar o convite.
          </p>
          <Link href="/convites" className="row-action-btn pago">
            Convidar alguém
          </Link>
        </div>
      </>
    );
  }

  const { inicio, fimExclusivo } = rangeDoMes(mes, ano);
  const supabase = await createClient();
  // Despesas da casa já pagas até o fim do mês (o saldo é acumulado). O banco corta em ~1000 linhas: em páginas.
  const despesasDaCasa = () =>
    supabase
      .from("lancamentos")
      .select(COLUNAS)
      .eq("household_id", ctx.householdId)
      .eq("resp_type", "casal")
      .eq("tipo", "Despesa")
      .eq("status_pagamento", "Pago")
      .lt("data", fimExclusivo);

  const [resAcertos, resPartes, resCategorias, resFixos, resSeus, despesas] = await Promise.all([
    // Poucos (um por acerto feito): cabem numa consulta. É por ela que se sabe se a 0020 já está no banco.
    supabase
      .from("acertos")
      .select("id, de_membro, para_membro, valor, data")
      .eq("household_id", ctx.householdId)
      .lt("data", fimExclusivo)
      .order("data")
      .order("id")
      .returns<AcertoDivisao[]>(),
    supabase
      .from("household_members")
      .select("id, parte_pct")
      .eq("household_id", ctx.householdId)
      .returns<{ id: string; parte_pct: number | null }[]>(),
    supabase
      .from("categorias")
      .select("id, nivel1, nome")
      .eq("household_id", ctx.householdId)
      .returns<Pick<Categoria, "id" | "nivel1" | "nome">[]>(),
    supabase
      .from("recorrentes")
      .select("id, descricao")
      .eq("household_id", ctx.householdId)
      .eq("ativo", true)
      .eq("resp_type", "casal")
      .is("pago_por", null)
      .order("descricao")
      .returns<Pick<Recorrente, "id" | "descricao">[]>(),
    // Gastos só seus no mês (a RLS já esconde os individuais dos outros): base do aviso de "De quem é" esquecido em "eu".
    supabase
      .from("lancamentos")
      .select("categoria_id, valor")
      .eq("household_id", ctx.householdId)
      .eq("resp_type", "member")
      .eq("resp_member_id", ctx.memberId)
      .eq("tipo", "Despesa")
      .gte("data", inicio)
      .lt("data", fimExclusivo)
      .returns<{ categoria_id: string | null; valor: number }[]>(),
    // Com pagador: todo o acumulado. Sem pagador: só as do mês (a lista "fora da conta"). Antes da 0020 a coluna
    // pago_por não existe e isto falha; o erro só vale depois de saber se a tabela de acertos existe.
    Promise.all([
      todasAsLinhas<DespesaDivisao>((de, ate) =>
        despesasDaCasa()
          .not("pago_por", "is", null)
          .order("data")
          .order("id")
          .range(de, ate)
          .returns<DespesaDivisao[]>(),
      ),
      todasAsLinhas<DespesaDivisao>((de, ate) =>
        despesasDaCasa()
          .is("pago_por", null)
          .gte("data", inicio)
          .order("data")
          .order("id")
          .range(de, ate)
          .returns<DespesaDivisao[]>(),
      ),
    ]).catch((erro: unknown) => ({ erro })),
  ]);

  if (ausenteNoBanco(resAcertos.error)) {
    return (
      <>
        {cabecalho}
        <div className="card">
          <p className="list-meta">A divisão precisa da migration 0020 no banco (veja o README).</p>
        </div>
      </>
    );
  }
  if ("erro" in despesas) throw despesas.erro;

  const partePorId = new Map(unwrap(resPartes).map((p) => [p.id, p.parte_pct]));
  const membros = ctx.members.map((m, idx) => ({
    id: m.id,
    nome:
      m.profiles?.display_name?.trim() ||
      (m.user_id === ctx.userId ? "Você" : `Parceiro(a) ${idx + 1}`),
    partePct: partePorId.get(m.id) ?? null,
  }));
  const categorias = unwrap(resCategorias);
  const [comPagador, semPagador] = despesas;
  const resultado = calcularDivisao({
    membros,
    despesas: [...comPagador, ...semPagador],
    acertos: unwrap(resAcertos),
    nivel1PorCategoria: new Map(categorias.map((c) => [c.id, c.nivel1])),
    inicio,
    fimExclusivo,
  });
  const nomeDaCategoria = new Map(categorias.map((c) => [c.id, c.nome]));
  // As linhas que a conta deixou de fora (sem pagador), para listar com o atalho de editar.
  const foraDaConta = new Set(resultado.semPagador.ids);
  // Erro nesta consulta só tira o aviso; a divisão em si não depende dela. Exclui categorias de lazer/restaurante.
  const seusComCaraDeCasal = gastosSeusComCaraDeCasal(
    resSeus.error ? [] : (resSeus.data ?? []),
    new Set([...comPagador, ...semPagador].map((d) => d.categoria_id).filter((c): c is string => !!c)),
    nomeDaCategoria,
  );

  return (
    <>
      {cabecalho}
      <PainelDivisao
        resultado={resultado}
        membros={membros}
        nomeDaCategoria={nomeDaCategoria}
        semPagador={semPagador.filter((d) => foraDaConta.has(d.id))}
        fixosSemPagador={unwrap(resFixos)}
        mes={mes}
        ano={ano}
        seusComCaraDeCasal={seusComCaraDeCasal}
      />
    </>
  );
}
