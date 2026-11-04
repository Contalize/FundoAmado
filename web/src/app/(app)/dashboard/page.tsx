import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CalendarRange,
  Check,
  CircleAlert,
  Clock,
  FolderKanban,
  Landmark,
  ListChecks,
  PiggyBank,
  Plus,
  Repeat,
  Scale,
  ShoppingCart,
  User,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { carregarContas, historicoDosFixos, todasAsLinhas, unwrap } from "@/lib/consulta";
import { mesesDaSerie, serieMensal } from "@/lib/analises";
import { nomeDoTipoConta, somarSaldos } from "@/lib/contas";
import { rangeDoMes, periodoAtual, hojeSP, somarDias, mesDaUrl, anoDaUrl } from "@/lib/periodo";
import {
  compararMes,
  comprometidoProximosMeses,
  diasRestantesNoMes,
  mediaDeReceitasAnteriores,
  projetarMes,
  sobraPorDia,
  somarMeses,
} from "@/lib/projecao";
import { fixoEhDoUsuario, fixosJaCobertos, pedeConferencia } from "@/lib/fixos";
import { fmtBRL, fmtDataBR, MONTH_NAMES } from "@/lib/format";
import { parcelaTexto } from "@/lib/lancamentos";
import { separarPendencias } from "@/lib/vencimentos";
import { aporteSugerido, textoAporte } from "@/lib/metas";
import { estadoDoConvite } from "@/lib/convites";
import { MonthSelector } from "@/components/MonthSelector";
import { PageHead } from "@/components/PageHead";
import { InviteCard } from "@/components/InviteCard";
import { GraficoMeses } from "@/components/GraficoMeses";
import { PagarEmLote } from "@/components/lancamentos/PagarEmLote";
import type { ModuloId } from "@/lib/modulos";
import { Progresso } from "@/components/projetos/Progresso";
import { ActionButton } from "@/components/ActionButton";
import { marcarComoPago } from "../lancamentos/actions";
import { desfazerFixoDoMes, lancarRecorrente, lancarTodosRecorrentes } from "../orcamento/actions";
import type {
  Categoria,
  HouseholdInvite,
  Lancamento,
  Meta,
  Projeto,
  Provisao,
  Recorrente,
  Tarefa,
} from "@/lib/supabase/types";

type LancamentoVencimento = Pick<
  Lancamento,
  | "id"
  | "data"
  | "data_pagamento"
  | "descricao"
  | "valor"
  | "parcela_num"
  | "parcela_total"
  | "categoria_id"
  | "projeto_id"
  | "recorrente_id"
  | "created_at"
>;
type TarefaResumo = Pick<Tarefa, "id" | "titulo" | "prazo">;

const VENCIMENTOS_VISIVEIS = 3;

export const metadata: Metadata = { title: "Início" };

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; ano?: string }>;
}) {
  const ctx = await exigirHousehold();

  const sp = await searchParams;
  const atual = periodoAtual();
  const mes = mesDaUrl(sp.mes, atual.mes);
  const ano = anoDaUrl(sp.ano, atual.ano);
  const { inicio, fimExclusivo } = rangeDoMes(mes, ano);
  const hoje = hojeSP();
  const em7Dias = somarDias(hoje, 7);
  // Janelas do motor de projeção: 3 meses para trás (média das receitas) e 3 para a frente (comprometido).
  const visto = { mes, ano };
  const apos3 = somarMeses(visto, 3);
  const fimComprometido = rangeDoMes(apos3.mes, apos3.ano).fimExclusivo;
  const antes3 = somarMeses(visto, -3);
  const inicioHistorico = rangeDoMes(antes3.mes, antes3.ano).inicio;
  // Primeiro dia do mais antigo dos 6 meses do gráfico "Últimos 6 meses".
  const primeiroDaSerie = mesesDaSerie(mes, ano, 6)[0];
  const inicioDaSerie = rangeDoMes(primeiroDaSerie.mes, primeiroDaSerie.ano).inicio;

  const supabase = await createClient();
  const [
    lista,
    resCategorias,
    vencimentos,
    resProjetosAtivos,
    gastoProjetos,
    resTarefasSemana,
    resConvites,
    resRecorrentes,
    resMetas,
    resContas,
    resProvisoes,
    resFuturos,
    resHistoricoReceitas,
    resPulados,
    resCompras,
    linhasDaSerie,
  ] = await Promise.all([
    // Em páginas (aqui e nas duas consultas de lançamentos abaixo): o banco corta em ~1000 linhas sem avisar, e
    // somar só parte do mês seria mentir. O `id` desempata linhas com a mesma data entre uma página e outra.
    todasAsLinhas<Lancamento>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("*")
        .eq("household_id", ctx.householdId)
        .gte("data", inicio)
        .lt("data", fimExclusivo)
        .order("data", { ascending: false })
        .order("id")
        .range(de, ate)
        .returns<Lancamento[]>(),
    ),
    supabase
      .from("categorias")
      .select("id, household_id, nome, nivel1, nivel2")
      .eq("household_id", ctx.householdId)
      .returns<Categoria[]>(),
    // Vencimentos: atrasadas (antes de hoje) + próximos 7 dias. Ancorado em hoje, não no mês
    // navegado pelo MonthSelector. O lte já deixa de fora quem não tem data_pagamento.
    todasAsLinhas<LancamentoVencimento>((de, ate) =>
      supabase
        .from("lancamentos")
        .select(
          "id, data, data_pagamento, descricao, valor, parcela_num, parcela_total, categoria_id, projeto_id, recorrente_id, created_at",
        )
        .eq("household_id", ctx.householdId)
        .eq("tipo", "Despesa")
        .eq("status_pagamento", "A Pagar")
        .lte("data_pagamento", em7Dias)
        .order("data_pagamento")
        .order("id")
        .range(de, ate)
        .returns<LancamentoVencimento[]>(),
    ),
    supabase
      .from("projetos")
      .select("*")
      .eq("household_id", ctx.householdId)
      .eq("status", "Ativo")
      .order("created_at")
      .returns<Projeto[]>(),
    // Gasto do projeto = soma das despesas ligadas, sempre (não só do mês navegado) — mesmo
    // cálculo de src/app/(app)/projetos/page.tsx.
    todasAsLinhas<Pick<Lancamento, "projeto_id" | "valor">>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("projeto_id, valor")
        .eq("household_id", ctx.householdId)
        .eq("tipo", "Despesa")
        .not("projeto_id", "is", null)
        .order("id")
        .range(de, ate)
        .returns<Pick<Lancamento, "projeto_id" | "valor">[]>(),
    ),
    supabase
      .from("tarefas")
      .select("id, titulo, prazo")
      .eq("household_id", ctx.householdId)
      .neq("status", "Concluída")
      .lte("prazo", em7Dias)
      .order("prazo")
      .limit(10)
      .returns<TarefaResumo[]>(),
    supabase
      .from("household_invites")
      .select("expires_at, used_at")
      .eq("household_id", ctx.householdId)
      .returns<Pick<HouseholdInvite, "expires_at" | "used_at">[]>(),
    supabase
      .from("recorrentes")
      .select("id, descricao, valor, dia_vencimento, categoria_id, resp_type, resp_member_id")
      .eq("household_id", ctx.householdId)
      .eq("ativo", true)
      .order("dia_vencimento")
      .returns<
        Pick<Recorrente, "id" | "descricao" | "valor" | "dia_vencimento" | "categoria_id" | "resp_type" | "resp_member_id">[]
      >(),
    supabase
      .from("metas")
      .select("*")
      .eq("household_id", ctx.householdId)
      .order("data_alvo", { nullsFirst: false })
      .returns<Meta[]>(),
    // Antes da 0008 volta { disponivel: false } e o cartão de saldos simplesmente não aparece.
    carregarContas(supabase, ctx.householdId),
    // Motor de projeção (MOTOR_E_PSICOLOGIA R4 e R6): provisões pendentes do mês e dos 3 seguintes...
    supabase
      .from("provisoes")
      .select("valor, data_prevista")
      .eq("household_id", ctx.householdId)
      .eq("status", "Pendente")
      .gte("data_prevista", inicio)
      .lt("data_prevista", fimComprometido)
      .returns<Pick<Provisao, "valor" | "data_prevista">[]>(),
    // ...as despesas já cadastradas (parcelas) para os 3 meses seguintes...
    supabase
      .from("lancamentos")
      .select("valor, data, recorrente_id")
      .eq("household_id", ctx.householdId)
      .eq("tipo", "Despesa")
      .eq("status_pagamento", "A Pagar")
      .gte("data", fimExclusivo)
      .lt("data", fimComprometido)
      .returns<Pick<Lancamento, "valor" | "data" | "recorrente_id">[]>(),
    // ...e as receitas recebidas nos 3 meses anteriores (a média que sustenta a receita esperada).
    supabase
      .from("lancamentos")
      .select("id, valor, data")
      .eq("household_id", ctx.householdId)
      .eq("tipo", "Receita")
      .eq("status_pagamento", "Pago")
      .gte("data", inicioHistorico)
      .lt("data", inicio)
      .order("data", { ascending: false })
      .returns<Pick<Lancamento, "id" | "valor" | "data">[]>(),
    // Fixos que a pessoa pulou neste mês (0011). Antes dela, a consulta falha e o recurso fica desligado.
    supabase
      .from("recorrentes_pulados")
      .select("recorrente_id")
      .eq("household_id", ctx.householdId)
      .eq("competencia", inicio)
      .returns<{ recorrente_id: string }[]>(),
    // Itens ainda a comprar nas listas de compras (0012): só a contagem. Antes dela a consulta falha e o card some.
    supabase
      .from("itens_compra")
      .select("id", { count: "exact", head: true })
      .eq("household_id", ctx.householdId)
      .is("comprado_em", null)
      .is("arquivado_em", null),
    // Receitas e despesas dos 6 meses que terminam no mês visto (o gráfico "Últimos 6 meses"). Em páginas, porque
    // seis meses podem passar do limite de 1000 linhas do banco. É um card auxiliar: qualquer falha o esconde.
    todasAsLinhas<{ data: string; valor: number; tipo: string }>((de, ate) =>
      supabase
        .from("lancamentos")
        .select("data, valor, tipo")
        .eq("household_id", ctx.householdId)
        .gte("data", inicioDaSerie)
        .lt("data", fimExclusivo)
        .order("data")
        .order("id")
        .range(de, ate)
        .returns<{ data: string; valor: number; tipo: string }[]>(),
    ).catch(() => null),
  ]);

  const categoriaPorId = new Map(unwrap(resCategorias).map((c) => [c.id, c]));

  const receitas = lista.filter((l) => l.tipo === "Receita");
  const receitaTotal = receitas.reduce((s, l) => s + l.valor, 0);
  const despesas = lista.filter((l) => l.tipo !== "Receita");
  const despesaTotal = despesas.reduce((s, l) => s + l.valor, 0);
  const saldo = receitaTotal - despesaTotal;
  // Sem receita lançada o "saldo" é só a despesa com sinal trocado: enganoso, então some.
  const semReceitas = receitas.length === 0;
  const aPagarItems = despesas.filter((l) => l.status_pagamento === "A Pagar");

  const porCategoria = new Map<string, number>();
  for (const l of despesas) {
    const key = categoriaPorId.get(l.categoria_id)?.nivel2 ?? "Outros";
    porCategoria.set(key, (porCategoria.get(key) ?? 0) + l.valor);
  }
  const topCategorias = [...porCategoria.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxCategoria = Math.max(...topCategorias.map(([, v]) => v), 1);

  const porResponsavel = new Map<string, number>();
  for (const l of despesas) {
    const key = l.resp_type === "casal" ? "casal" : (l.resp_member_id ?? "outro");
    porResponsavel.set(key, (porResponsavel.get(key) ?? 0) + l.valor);
  }
  const maxResponsavel = Math.max(...porResponsavel.values(), 1);

  const recentes = lista.slice(0, 5);

  // Módulo oculto pela pessoa (Mais → Escolher módulos): o card dele some do Início; os dados continuam.
  const ver = (m: ModuloId) => ctx.modulos.includes(m);
  const tarefasSemana = ver("tarefas") ? unwrap(resTarefasSemana) : [];
  // Uma tabela auxiliar nunca derruba o Início: qualquer falha na leitura (ex.: antes da 0012) esconde o card.
  const itensAComprar = !ver("mercado") || resCompras.error ? 0 : (resCompras.count ?? 0);
  const serie6 = linhasDaSerie ? serieMensal(linhasDaSerie, mes, ano, 6) : null;

  const projetosAtivos = unwrap(resProjetosAtivos);
  // O nome do projeto continua nos vencimentos (projetoPorId); só o card de projetos depende do módulo.
  const projetosNoInicio = ver("projetos") ? projetosAtivos : [];
  const gastoPorProjeto = new Map<string, number>();
  for (const l of gastoProjetos) {
    if (l.projeto_id) gastoPorProjeto.set(l.projeto_id, (gastoPorProjeto.get(l.projeto_id) ?? 0) + l.valor);
  }

  const vencimentosTotal = vencimentos.reduce((s, l) => s + l.valor, 0);
  // Fixos que se lançam sozinhos: ligado quando existe a tabela de pulados (0011). "Novo" = lançado de um
  // fixo nos últimos 7 dias.
  // Qualquer falha na leitura desliga o recurso nesta tela (o servidor já se comporta assim): uma tabela
  // auxiliar nunca derruba o Início.
  const autoAtivo = !resPulados.error;
  const pulados = new Set((resPulados.data ?? []).map((p) => p.recorrente_id));
  const novoDesde = `${somarDias(hoje, -7)}T00:00:00`;
  const ehFixoNovo = (l: LancamentoVencimento) => autoAtivo && !!l.recorrente_id && l.created_at >= novoDesde;
  // Fixo de valor que varia (água, luz) entra com o valor do último mês: o recém-lançado pede "confira na conta".
  // Uma consulta, só quando há fixo novo; se falhar, só o aviso some.
  const historicoNovos = (await historicoDosFixos(supabase, ctx.householdId, vencimentos.filter(ehFixoNovo))).data ?? [];
  // Fixos ativos que são do usuário (o individual do parceiro nem deveria chegar aqui; é a segunda trava).
  const fixosAtivos = unwrap(resRecorrentes).filter((r) => fixoEhDoUsuario(r, ctx.memberId));
  // Cobertos = já têm lançamento no mês, do próprio fixo ou lançado à mão (senão a despesa dobraria na
  // sobra). Os que faltam: um toque lança todos (e repetir não duplica).
  const feitos = fixosJaCobertos(
    fixosAtivos,
    lista.filter((l) => l.tipo === "Despesa"),
  );
  const fixasPendentes = mes === atual.mes && ano === atual.ano ? fixosAtivos.filter((r) => !feitos.has(r.id)) : [];
  // Os pulados ficam na lista (com a opção de lançar mesmo assim), mas não contam no total nem no "lançar todas".
  const fixasParaLancar = fixasPendentes.filter((r) => !pulados.has(r.id));
  const fixasTotal = fixasParaLancar.reduce((s, r) => s + r.valor, 0);
  // Motor de projeção: do mês em curso para a frente o mês mostra pago + a pagar + o que ainda vem. Mês
  // passado é fato consumado: fica o resultado real (mais abaixo).
  const emCurso = compararMes(visto, atual) === 0;
  const projetavel = compararMes(visto, atual) >= 0;
  const provisoes = unwrap(resProvisoes);
  const historicoReceitas = unwrap(resHistoricoReceitas);
  const proj = projetavel
    ? projetarMes({
        receitas: receitas.map((l) => ({ valor: l.valor, status: l.status_pagamento })),
        despesasLancadas: despesas.map((l) => l.valor),
        fixosPendentes: fixosAtivos.filter((r) => !feitos.has(r.id) && !pulados.has(r.id)).map((r) => r.valor),
        provisoesPendentes: provisoes
          .filter((p) => p.data_prevista >= inicio && p.data_prevista < fimExclusivo)
          .map((p) => p.valor),
        mediaReceitas: mediaDeReceitasAnteriores(historicoReceitas, visto),
      })
    : null;
  const porDia = proj && emCurso ? sobraPorDia(proj.sobra, diasRestantesNoMes(hoje)) : null;
  const comprometido = projetavel
    ? comprometidoProximosMeses({ lancamentos: unwrap(resFuturos), fixos: fixosAtivos, provisoes }, visto, 3)
    : [];
  const totalComprometido = comprometido.reduce((s, m) => s + m.total, 0);
  // Para o atalho "lançar a receita deste mês" (copia a última receita recebida).
  const ultimaReceita = historicoReceitas[0];
  // Metas ainda por bater, as de prazo mais próximo primeiro.
  const metasAbertas = ver("planejar") ? unwrap(resMetas).filter((m) => m.valor_atual < m.valor_alvo) : [];
  const linhaVencimento = (l: LancamentoVencimento) => {
    const atrasada = (l.data_pagamento ?? hoje) < hoje;
    const fixoNovo = ehFixoNovo(l);
    return (
      <div key={l.id} className="list-row venc">
        <div className="list-main">
          <div className="list-title">{l.descricao}</div>
          <div className="list-meta">
            {atrasada && <span className="tag-atrasada">Atrasada</span>}
            {fixoNovo && <span className="tag-novo">Fixo novo</span>}
            {[l.data_pagamento === hoje ? "Hoje" : fmtDataBR(l.data_pagamento ?? ""), ...detalhes(l)].join(" · ")}
          </div>
          {fixoNovo && pedeConferencia(l, historicoNovos) && (
            <div className="list-meta">valor do último mês — confira na conta</div>
          )}
        </div>
        <div className="list-side">
          <span className={`list-amount${atrasada ? " atrasada" : ""}`}>{fmtBRL(l.valor)}</span>
          <ActionButton
            className="row-action-btn pago"
            ariaLabel={`Marcar ${l.descricao} como paga`}
            label={
              <>
                <Check size={16} aria-hidden /> Marcar pago
              </>
            }
            action={marcarComoPago.bind(null, l.id)}
          />
          {fixoNovo && (
            <ActionButton
              label="Desfazer"
              confirmMsg={`Não vou pagar “${l.descricao}” neste mês? Ele sai da lista e volta no mês que vem.`}
              action={desfazerFixoDoMes.bind(null, l.id)}
            />
          )}
        </div>
      </div>
    );
  };
  // O resumo mostra o atraso (de qualquer mês) separado do que ainda vence no mês visto.
  const { atrasadas, aVencer } = separarPendencias(vencimentos, aPagarItems, hoje);
  const projetoPorId = new Map(projetosAtivos.map((p) => [p.id, p]));
  // "3/4 · Moradia - Manutenção · Reforma": o que o nome sozinho não diz.
  const detalhes = (l: {
    parcela_num: number | null;
    parcela_total: number | null;
    categoria_id: string;
    projeto_id: string | null;
  }) =>
    [
      parcelaTexto(l.parcela_num, l.parcela_total) && `parcela ${parcelaTexto(l.parcela_num, l.parcela_total)}`,
      categoriaPorId.get(l.categoria_id)?.nome,
      l.projeto_id ? projetoPorId.get(l.projeto_id)?.nome : undefined,
    ].filter(Boolean);
  // Um título de grupo só aparece se algum card dele aparece.
  const temAcao = vencimentos.length > 0 || tarefasSemana.length > 0 || fixasPendentes.length > 0;
  const contasAtivas = resContas.contas.filter((c) => !c.arquivada);
  // Atalho para a Divisão da casa: com 2+ pessoas e alguma despesa do casal paga no mês que já diz quem pagou
  // (antes da 0020 o campo pago_por nem vem e o card não aparece).
  const temDivisao =
    ctx.members.length > 1 &&
    lista.some((l) => l.tipo === "Despesa" && l.resp_type === "casal" && l.status_pagamento === "Pago" && !!l.pago_por);
  const temVisaoGeral =
    temDivisao ||
    resContas.disponivel ||
    totalComprometido > 0 ||
    projetosNoInicio.length > 0 ||
    metasAbertas.length > 0 ||
    topCategorias.length > 1 ||
    porResponsavel.size > 1;

  const temVaga = ctx.members.length < ctx.maxMembers;
  const temConvitePendente = unwrap(resConvites).some((c) => estadoDoConvite(c) === "pendente");

  // Heurística simples de primeiro uso (não é exata: um mês/semana parado também bate aqui) —
  // só evita mostrar o guia pra quem claramente já usa o app.
  const primeiroUso =
    lista.length === 0 && projetosAtivos.length === 0 && tarefasSemana.length === 0;

  return (
    <>
      <PageHead titulo="Início">
        <MonthSelector mes={mes} ano={ano} />
      </PageHead>

      {primeiroUso && (
        <div className="card">
          <div className="card-title">Vamos começar</div>
          <ol className="passos">
            <li>
              <Link href="/orcamento?aba=fixos">Cadastre suas contas fixas</Link>
            </li>
            <li>
              <Link href="/projetos">Crie um projeto</Link> (viagem, casamento, reforma...)
            </li>
            <li>Convide mais alguém — logo abaixo, se e quando quiser</li>
          </ol>
        </div>
      )}

      {/* Duas colunas no desktop (ação à esquerda, visão geral à direita); uma só no celular. */}
      <div className="dash-grid">
        <div className="dash-col">
          <div className="card resumo">
            <div className="resumo-principal">
              {proj && proj.receitaEsperada > 0 ? (
                <>
                  <div className="resumo-label">Sobra do mês</div>
                  <div className={`resumo-valor${proj.sobra >= 0 ? " positivo" : ""}`}>{fmtBRL(proj.sobra)}</div>
                  <div className="resumo-sub">
                    {proj.sobra >= 0
                      ? "receita esperada − o que já saiu − o que ainda vem"
                      : `o mês fecha ${fmtBRL(-proj.sobra)} abaixo se nada mudar`}
                  </div>
                  {ctx.members.length > 1 && (
                    <div className="resumo-sub">Inclui o que é de todos e o que é só seu.</div>
                  )}
                  <div className="resumo-cols tres">
                    <div>
                      <div className="resumo-col-label">Receita esperada</div>
                      <div className="resumo-col-valor receita">{fmtBRL(proj.receitaEsperada)}</div>
                    </div>
                    <div>
                      <div className="resumo-col-label">Já lançado</div>
                      <div className="resumo-col-valor">{fmtBRL(proj.despesasLancadas)}</div>
                    </div>
                    <div>
                      <div className="resumo-col-label">Ainda vem</div>
                      <div className="resumo-col-valor">{fmtBRL(proj.aindaVem)}</div>
                    </div>
                  </div>
                  {/* A premissa à vista (MOTOR R4, PESQUISA O7): quem vê um número sem saber de onde veio desconfia. */}
                  <details className="ver-mais premissa">
                    <summary>Como chegamos nesse número</summary>
                    <ul className="premissa-lista">
                      <li>
                        <span>Receita já recebida</span>
                        <span>{fmtBRL(proj.receitaRecebida)}</span>
                      </li>
                      {proj.receitaAReceber > 0 && (
                        <li>
                          <span>Receita a receber (lançada)</span>
                          <span>{fmtBRL(proj.receitaAReceber)}</span>
                        </li>
                      )}
                      {proj.receitaEstimada > 0 && (
                        <li>
                          <span>Receita estimada pela média dos meses anteriores</span>
                          <span>{fmtBRL(proj.receitaEstimada)}</span>
                        </li>
                      )}
                      <li>
                        <span>Despesas do mês (pagas e a pagar)</span>
                        <span>− {fmtBRL(proj.despesasLancadas)}</span>
                      </li>
                      {proj.fixosPendentes > 0 && (
                        <li>
                          <span>Contas fixas ainda não lançadas</span>
                          <span>− {fmtBRL(proj.fixosPendentes)}</span>
                        </li>
                      )}
                      {proj.provisoesPendentes > 0 && (
                        <li>
                          <span>Provisões pendentes do mês</span>
                          <span>− {fmtBRL(proj.provisoesPendentes)}</span>
                        </li>
                      )}
                      <li className="total">
                        <span>Sobra do mês</span>
                        <span>{fmtBRL(proj.sobra)}</span>
                      </li>
                    </ul>
                    {proj.receitaEstimada > 0 && (
                      <p className="premissa-nota">
                        A receita estimada vem da média dos meses anteriores. Quando a receita for lançada, o
                        número passa a usar o valor real.
                      </p>
                    )}
                    {porDia !== null && (
                      <p className="premissa-nota">
                        Se nada mais mudar, dá cerca de {fmtBRL(porDia)} por dia nos {diasRestantesNoMes(hoje)} dias
                        que faltam.
                      </p>
                    )}
                    <div className="premissa-acoes">
                      {proj.receitaEstimada > 0 && ultimaReceita && (
                        <Link href={`/lancamentos/novo?copiar=${ultimaReceita.id}`} className="row-action-btn">
                          Lançar a receita deste mês
                        </Link>
                      )}
                      <Link href={`/orcamento?aba=fixos&mes=${mes}&ano=${ano}`} className="row-action-btn">
                        Ver fixos
                      </Link>
                      <Link href={`/orcamento?aba=provisoes&mes=${mes}&ano=${ano}`} className="row-action-btn">
                        Ver provisões
                      </Link>
                    </div>
                  </details>
                </>
              ) : (
                <>
                  <div className="resumo-label">{semReceitas ? "Gasto do mês" : "Saldo do mês"}</div>
                  <div className={`resumo-valor${semReceitas ? "" : saldo < 0 ? " negativo" : " positivo"}`}>
                    {fmtBRL(semReceitas ? despesaTotal : saldo)}
                  </div>
                  {/* O mês vale pela data do lançamento (competência): marcar como pago não muda o mês. */}
                  <div className="resumo-sub">
                    {semReceitas ? `${despesas.length} lançamento(s)` : "receitas − despesas"} · por data do lançamento
                  </div>
                  {ctx.members.length > 1 && (
                    <div className="resumo-sub">Inclui o que é de todos e o que é só seu.</div>
                  )}
                  {proj && proj.aindaVem > 0 && (
                    <div className="resumo-sub">
                      Ainda vem {fmtBRL(proj.aindaVem)} em fixos e provisões. Lance a receita do mês para ver a sobra.
                    </div>
                  )}
                  {!semReceitas && (
                    <div className="resumo-cols">
                      <div>
                        <div className="resumo-col-label">Receitas</div>
                        <div className="resumo-col-valor receita">{fmtBRL(receitaTotal)}</div>
                      </div>
                      <div>
                        <div className="resumo-col-label">Despesas</div>
                        <div className="resumo-col-valor">{fmtBRL(despesaTotal)}</div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
            {(atrasadas.qtd > 0 || aVencer.qtd > 0) && (
              <div className="resumo-avisos">
                {atrasadas.qtd > 0 && (
                  <div className="resumo-alerta atraso">
                    <CircleAlert size={16} aria-hidden />
                    <span>
                      {fmtBRL(atrasadas.total)} em atraso, de qualquer mês · {atrasadas.qtd} conta(s)
                    </span>
                  </div>
                )}
                {aVencer.qtd > 0 && (
                  <div className="resumo-alerta">
                    <Clock size={16} aria-hidden />
                    <span>
                      {fmtBRL(aVencer.total)} a vencer neste mês · {aVencer.qtd} conta(s)
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

      {temAcao && <div className="section-title">Precisa de ação</div>}

      {fixasPendentes.length > 0 && (
        <div className="card">
          <div className="card-title">
            <Repeat size={18} aria-hidden />
            Contas fixas de {MONTH_NAMES[mes - 1].toLowerCase()}
            <span className="card-title-extra">{fmtBRL(fixasTotal)}</span>
          </div>
          {fixasPendentes.slice(0, 4).map((r) => (
            <div key={r.id} className="list-row">
              <div className="list-main">
                <div className="list-title">{r.descricao}</div>
                <div className="list-meta">
                  todo dia {r.dia_vencimento}
                  {pulados.has(r.id) && " · pulada neste mês"}
                </div>
              </div>
              <span className="list-amount">{fmtBRL(r.valor)}</span>
              {pulados.has(r.id) && (
                <ActionButton
                  label="Lançar mesmo assim"
                  action={lancarRecorrente.bind(null, r.id, mes, ano)}
                />
              )}
            </div>
          ))}
          {fixasPendentes.length > 4 && (
            <p className="list-meta">e mais {fixasPendentes.length - 4} fixa(s)</p>
          )}
          {autoAtivo && (
            <p className="list-meta">
              Entram sozinhas até 7 dias antes do vencimento (débito automático, no dia). Já passou do
              vencimento? Lance aqui.
            </p>
          )}
          {fixasParaLancar.length > 0 && (
            <div className="lote">
              <ActionButton
                className="row-action-btn pago"
                label={`Lançar ${fixasParaLancar.length === 1 ? "a 1 fixa" : `as ${fixasParaLancar.length} fixas`} de ${MONTH_NAMES[mes - 1].toLowerCase()}`}
                confirmMsg={`Lançar ${fixasParaLancar.length} conta(s) fixa(s), ${fmtBRL(fixasTotal)}, neste mês?`}
                action={lancarTodosRecorrentes.bind(null, mes, ano)}
              />
            </div>
          )}
        </div>
      )}

      {vencimentos.length > 0 && (
        <div className="card">
          <div className="card-title">
            <CalendarClock size={18} aria-hidden />
            Vencimentos
            <span className="card-title-extra">{fmtBRL(vencimentosTotal)}</span>
          </div>
          {vencimentos.slice(0, VENCIMENTOS_VISIVEIS).map(linhaVencimento)}
          {/* As mais antigas já aparecem primeiro; o resto fica recolhido para o cartão não virar tela inteira. */}
          {vencimentos.length > VENCIMENTOS_VISIVEIS && (
            <details className="ver-mais">
              <summary>Ver mais {vencimentos.length - VENCIMENTOS_VISIVEIS}</summary>
              {vencimentos.slice(VENCIMENTOS_VISIVEIS).map(linhaVencimento)}
            </details>
          )}
          {/* Atraso acumulado (ex.: contas antigas que já foram pagas e ninguém baixou): 1 toque + confirmação. */}
          {atrasadas.qtd > 1 && (
            <div className="lote">
              <PagarEmLote
                ids={vencimentos.filter((l) => (l.data_pagamento ?? hoje) < hoje).map((l) => l.id)}
                total={atrasadas.total}
                rotulo={`Marcar as ${atrasadas.qtd} atrasadas como pagas`}
              />
            </div>
          )}
        </div>
      )}

      {tarefasSemana.length > 0 && (
        <div className="card">
          <div className="card-title">
            <ListChecks size={18} aria-hidden />
            Tarefas a fazer
          </div>
          {tarefasSemana.map((t) => (
            <div key={t.id} className="list-row">
              <div className="list-title list-main">{t.titulo}</div>
              <span className="list-meta">
                {(t.prazo ?? hoje) < hoje && <span className="tag-atrasada">Atrasada</span>}
                {t.prazo === hoje ? "Hoje" : fmtDataBR(t.prazo ?? "")}
              </span>
            </div>
          ))}
          <Link href="/tarefas" className="card-link">
            Ver todas as tarefas <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}

      {itensAComprar > 0 && (
        <div className="card">
          <div className="card-title">
            <ShoppingCart size={18} aria-hidden />
            Lista de compras
            <span className="card-title-extra">{itensAComprar === 1 ? "1 item" : `${itensAComprar} itens`}</span>
          </div>
          <Link href="/compras" className="card-link">
            Abrir a lista <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}

        </div>
        <div className="dash-col">
      {temVisaoGeral && <div className="section-title">Visão geral</div>}

      {resContas.disponivel && (
        <div className="card">
          <div className="card-title">
            <Landmark size={18} aria-hidden />
            Saldos
            {contasAtivas.length > 0 && (
              <span className="card-title-extra">{fmtBRL(somarSaldos(contasAtivas))}</span>
            )}
          </div>
          {contasAtivas.length === 0 ? (
            <p className="list-meta">Cadastre suas contas para ver quanto tem em cada uma.</p>
          ) : (
            contasAtivas.map((c) => (
              <div key={c.id} className="list-row">
                <div className="list-main">
                  <div className="list-title">{c.nome}</div>
                  <div className="list-meta">
                    {nomeDoTipoConta(c.tipo)} · {c.resp_type === "casal" ? ctx.householdName : "Só minha"}
                  </div>
                </div>
                <span className={`list-amount${c.saldo < 0 ? " atrasada" : ""}`}>{fmtBRL(c.saldo)}</span>
              </div>
            ))
          )}
          <Link href="/conta/contas" className="card-link">
            {contasAtivas.length === 0 ? "Cadastrar contas" : "Gerenciar contas"} <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}

      {totalComprometido > 0 && (
        <div className="card">
          <div className="card-title">
            <CalendarRange size={18} aria-hidden />
            Já comprometido
            <span className="card-title-extra">{fmtBRL(totalComprometido)}</span>
          </div>
          <p className="list-meta">Parcelas, fixos e provisões dos próximos meses (os fixos contam repetindo todo mês).</p>
          {comprometido.map((m) => (
            <div key={`${m.ano}-${m.mes}`} className="list-row">
              <div className="list-main">
                <div className="list-title">
                  {MONTH_NAMES[m.mes - 1]}
                  {m.ano !== ano ? ` de ${m.ano}` : ""}
                </div>
                <div className="list-meta">
                  {[
                    m.lancado > 0 && `lançado ${fmtBRL(m.lancado)}`,
                    m.fixos > 0 && `fixos ${fmtBRL(m.fixos)}`,
                    m.provisoes > 0 && `provisões ${fmtBRL(m.provisoes)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              <span className="list-amount">{fmtBRL(m.total)}</span>
            </div>
          ))}
        </div>
      )}

      {projetosNoInicio.length > 0 && (
        <div className="card">
          <div className="card-title">
            <FolderKanban size={18} aria-hidden />
            Projetos ativos
          </div>
          {projetosNoInicio.map((p) => {
            const gasto = gastoPorProjeto.get(p.id) ?? 0;
            const pct = p.orcamento_total > 0 ? Math.round((gasto / p.orcamento_total) * 100) : null;
            return (
              <Link key={p.id} href={`/projetos/${p.id}`} className="bar-row">
                <div className="bar-head">
                  <span className="bar-head-nome">
                    {p.icone} {p.nome}
                  </span>
                  <span className="bar-head-valor">
                    {fmtBRL(gasto)}
                    {pct !== null && (
                      <span>
                        {" "}
                        / {fmtBRL(p.orcamento_total)} · {pct}%
                      </span>
                    )}
                  </span>
                </div>
                {/* Prazo vencido e ainda ativo: ou faltam lançamentos, ou o projeto já terminou. */}
                {p.data_limite && p.data_limite < hoje && (
                  <div className="list-meta">
                    <span className="tag-atrasada">Prazo encerrado</span>
                    em {fmtDataBR(p.data_limite)}: encerre o projeto ou complete os lançamentos
                  </div>
                )}
                {p.orcamento_total > 0 && (
                  <Progresso pct={(gasto / p.orcamento_total) * 100} alerta={gasto > p.orcamento_total} />
                )}
              </Link>
            );
          })}
        </div>
      )}

      {metasAbertas.length > 0 && (
        <div className="card">
          <div className="card-title">
            <PiggyBank size={18} aria-hidden />
            Metas
          </div>
          {metasAbertas.slice(0, 3).map((m) => {
            const pct = (m.valor_atual / m.valor_alvo) * 100;
            return (
              <Link key={m.id} href="/orcamento?aba=metas" className="bar-row">
                <div className="bar-head">
                  <span className="bar-head-nome">
                    {m.icone} {m.titulo}
                  </span>
                  <span className="bar-head-valor">
                    {fmtBRL(m.valor_atual)}
                    <span>
                      {" "}
                      / {fmtBRL(m.valor_alvo)} · {Math.floor(pct)}%
                    </span>
                  </span>
                </div>
                <Progresso pct={pct} />
                <div className="list-meta">{textoAporte(aporteSugerido(m.valor_alvo, m.valor_atual, m.data_alvo, hoje))}</div>
              </Link>
            );
          })}
          <Link href="/orcamento?aba=metas" className="card-link">
            {metasAbertas.length > 3 ? `Ver as ${metasAbertas.length} metas` : "Ver metas"} <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}

      {/* Só com pelo menos 2 meses com movimento: um mês sozinho não é evolução. */}
      {serie6 && serie6.filter((m) => m.despesa > 0 || m.receita > 0).length >= 2 && (
        <div className="card">
          <GraficoMeses serie={serie6} mes={mes} ano={ano} titulo="Últimos 6 meses" />
          <Link href={`/lancamentos/analises?mes=${mes}&ano=${ano}`} className="card-link">
            Ver análises <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}

      {/* Com uma só categoria a barra é sempre 100%: não informa nada. */}
      {topCategorias.length > 1 && (
        <div className="card">
          <div className="card-title">Por categoria</div>
          {topCategorias.map(([nome, valor]) => (
            <div key={nome} className="bar-row">
              <div className="bar-head">
                <span className="bar-head-nome">{nome}</span>
                <span className="bar-head-valor">{fmtBRL(valor)}</span>
              </div>
              <div className="budget-bar">
                <div
                  className="budget-fill casal"
                  style={{ width: `${((valor / maxCategoria) * 100).toFixed(0)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Mesma regra: com um só responsável a barra é sempre 100%. */}
      {porResponsavel.size > 1 && (
        <div className="card">
          <div className="card-title">Por responsável</div>
          {ctx.members.map((m, i) => {
            const valor = porResponsavel.get(m.id) ?? 0;
            if (!valor) return null;
            return (
              <div key={m.id} className="bar-row">
                <div className="bar-head">
                  <span className="bar-head-nome">
                    <User size={16} aria-hidden />
                    {m.profiles?.display_name}
                  </span>
                  <span className="bar-head-valor">{fmtBRL(valor)}</span>
                </div>
                <div className="budget-bar">
                  <div
                    className={`budget-fill membro-${i}`}
                    style={{ width: `${((valor / maxResponsavel) * 100).toFixed(0)}%` }}
                  />
                </div>
              </div>
            );
          })}
          {(porResponsavel.get("casal") ?? 0) > 0 && (
            <div className="bar-row">
              <div className="bar-head">
                <span className="bar-head-nome">
                  <Users size={16} aria-hidden />
                  {ctx.householdName}
                </span>
                <span className="bar-head-valor">{fmtBRL(porResponsavel.get("casal") ?? 0)}</span>
              </div>
              <div className="budget-bar">
                <div
                  className="budget-fill casal"
                  style={{
                    width: `${(((porResponsavel.get("casal") ?? 0) / maxResponsavel) * 100).toFixed(0)}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {temDivisao && (
        <div className="card">
          <div className="card-title">
            <Scale size={18} aria-hidden />
            Divisão da casa
          </div>
          <Link href={`/lancamentos/divisao?mes=${mes}&ano=${ano}`} className="card-link">
            Quem pagou o quê e a parte de cada um <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}

      <div className="section-title">Atividade</div>

      <div className="card">
        <div className="card-title">Lançamentos recentes</div>
        {recentes.length === 0 ? (
          <>
            <p className="list-meta">Nenhum lançamento neste mês ainda.</p>
            <Link href="/lancamentos/novo" className="row-action-btn pago">
              <Plus size={16} aria-hidden /> Novo lançamento
            </Link>
          </>
        ) : (
          <>
            {recentes.map((l) => (
              <div key={l.id} className="list-row">
                <div className="list-main">
                  <div className="list-title">{l.descricao}</div>
                  <div className="list-meta">{[fmtDataBR(l.data), ...detalhes(l)].join(" · ")}</div>
                </div>
                <span className={`list-amount${l.tipo === "Receita" ? " receita" : ""}`}>
                  {l.tipo === "Receita" ? "+" : "-"}
                  {fmtBRL(l.valor)}
                </span>
              </div>
            ))}
            <Link href={`/lancamentos?mes=${mes}&ano=${ano}`} className="card-link">
              Ver todos os lançamentos <ArrowRight size={16} aria-hidden />
            </Link>
          </>
        )}
      </div>

      {temVaga && !temConvitePendente && <InviteCard />}
        </div>
      </div>
    </>
  );
}
