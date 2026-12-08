import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CalendarRange,
  Check,
  FolderKanban,
  Landmark,
  ListChecks,
  PiggyBank,
  Repeat,
  Scale,
  TriangleAlert,
  PawPrint,
  ShoppingCart,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import {
  carregarContas,
  diasNoVermelhoPorConta,
  faturasAteData,
  historicoDosFixos,
  todasAsLinhas,
  unwrap,
} from "@/lib/consulta";
import { mesesDaSerie, serieMensal } from "@/lib/analises";
import { chequeEspecial, nomeDoTipoConta, somarSaldos } from "@/lib/contas";
import { rangeDoMes, periodoAtual, hojeSP, somarDias, mesDaUrl, anoDaUrl } from "@/lib/periodo";
import { prazoDoCuidado } from "@/lib/pets";
import {
  compararMes,
  comprometidoProximosMeses,
  diasRestantesNoMes,
  mediaDeReceitasAnteriores,
  projetarMes,
  sobraPorDia,
  somarMeses,
  suaParte,
} from "@/lib/projecao";
import { fracaoDaParte } from "@/lib/divisao";
import { fixoEhDoUsuario, fixosJaCobertos, pedeConferencia } from "@/lib/fixos";
import { fmtBRL, fmtDataBR, MONTH_NAMES } from "@/lib/format";
import { parcelaTexto } from "@/lib/lancamentos";
import { separarPendencias } from "@/lib/vencimentos";
import { aporteSugerido, textoAporte } from "@/lib/metas";
import { estadoDoConvite } from "@/lib/convites";
import { diasSemLancar, gastoAteODia, passosConfiguracao, textoComparativo } from "@/lib/inicio";
import { MonthSelector } from "@/components/MonthSelector";
import { Monograma } from "@/components/Monograma";
import { PageHead } from "@/components/PageHead";
import { GraficoMeses } from "@/components/GraficoMeses";
import { Indicador } from "@/components/dashboard/Indicador";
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
type LancamentoRecente = Pick<
  Lancamento,
  "id" | "data" | "descricao" | "valor" | "tipo" | "parcela_num" | "parcela_total" | "categoria_id" | "projeto_id"
>;

const VENCIMENTOS_VISIVEIS = 3;
const RECENTES = 5;
// Teto da consulta de tarefas da semana: com ele cheio, o indicador mostra "10+".
const TAREFAS_NO_INICIO = 10;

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
  // Módulo oculto pela pessoa (Mais → Escolher módulos): o card dele some do Início e a consulta dele nem sai.
  const ver = (m: ModuloId) => ctx.modulos.includes(m);
  const semConsulta = { data: [] as never[], error: null, count: 0 };
  const [
    lista,
    resCategorias,
    vencimentosTodos,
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
    resPets,
    resTotalPets,
    linhasDaSerie,
    resRecentes,
    resPartes,
    faturasProximas,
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
    ver("projetos")
      ? todasAsLinhas<Pick<Lancamento, "projeto_id" | "valor">>((de, ate) =>
          supabase
            .from("lancamentos")
            .select("projeto_id, valor")
            .eq("household_id", ctx.householdId)
            .eq("tipo", "Despesa")
            .not("projeto_id", "is", null)
            .order("id")
            .range(de, ate)
            .returns<Pick<Lancamento, "projeto_id" | "valor">[]>(),
        )
      : [],
    ver("tarefas")
      ? supabase
          .from("tarefas")
          .select("id, titulo, prazo")
          .eq("household_id", ctx.householdId)
          .neq("status", "Concluída")
          .lte("prazo", em7Dias)
          .order("prazo")
          .limit(TAREFAS_NO_INICIO)
          .returns<TarefaResumo[]>()
      : semConsulta,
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
    ver("planejar")
      ? supabase
          .from("metas")
          .select("*")
          .eq("household_id", ctx.householdId)
          .order("data_alvo", { nullsFirst: false })
          .returns<Meta[]>()
      : semConsulta,
    // Antes da 0008 volta { disponivel: false } e o cartão de saldos simplesmente não aparece.
    carregarContas(supabase, ctx.householdId),
    // Motor de projeção (MOTOR_E_PSICOLOGIA R4 e R6): provisões pendentes do mês e dos 3 seguintes...
    supabase
      .from("provisoes")
      .select("valor, data_prevista, resp_type")
      .eq("household_id", ctx.householdId)
      .eq("status", "Pendente")
      .gte("data_prevista", inicio)
      .lt("data_prevista", fimComprometido)
      .returns<Pick<Provisao, "valor" | "data_prevista" | "resp_type">[]>(),
    // ...as despesas já cadastradas (parcelas) para os 3 meses seguintes...
    supabase
      .from("lancamentos")
      .select("valor, data, recorrente_id, descricao, categoria_id")
      .eq("household_id", ctx.householdId)
      .eq("tipo", "Despesa")
      .eq("status_pagamento", "A Pagar")
      .gte("data", fimExclusivo)
      .lt("data", fimComprometido)
      .returns<Pick<Lancamento, "valor" | "data" | "recorrente_id" | "descricao" | "categoria_id">[]>(),
    // ...e as receitas recebidas nos 3 meses anteriores (a média que sustenta a receita esperada).
    supabase
      .from("lancamentos")
      .select("id, valor, data, resp_type")
      .eq("household_id", ctx.householdId)
      .eq("tipo", "Receita")
      .eq("status_pagamento", "Pago")
      .gte("data", inicioHistorico)
      .lt("data", inicio)
      .order("data", { ascending: false })
      .returns<Pick<Lancamento, "id" | "valor" | "data" | "resp_type">[]>(),
    // Fixos que a pessoa pulou neste mês (0011). Antes dela, a consulta falha e o recurso fica desligado.
    supabase
      .from("recorrentes_pulados")
      .select("recorrente_id")
      .eq("household_id", ctx.householdId)
      .eq("competencia", inicio)
      .returns<{ recorrente_id: string }[]>(),
    // Itens ainda a comprar nas listas de compras (0012): só a contagem. Antes dela a consulta falha e o card some.
    ver("mercado")
      ? supabase
          .from("itens_compra")
          .select("id", { count: "exact", head: true })
          .eq("household_id", ctx.householdId)
          .is("comprado_em", null)
          .is("arquivado_em", null)
      : semConsulta,
    // Cuidados dos pets (0029) atrasados ou para os próximos 7 dias: a contagem e os 3 mais urgentes (qual pet, qual
    // cuidado). Antes da 0029 o card some.
    ver("pets")
      ? supabase
          .from("pet_cuidados")
          .select("pet_id, nome, tipo, proximo_em", { count: "exact" })
          .eq("household_id", ctx.householdId)
          .lte("proximo_em", em7Dias)
          .order("proximo_em", { ascending: true })
          .limit(3)
          .returns<{ pet_id: string; nome: string; tipo: string; proximo_em: string }[]>()
      : semConsulta,
    // Pets cadastrados (0029): o nome vai nos cuidados acima, e o cartão de Pets aparece mesmo sem cuidado próximo.
    ver("pets")
      ? supabase
          .from("pets")
          .select("id, nome")
          .eq("household_id", ctx.householdId)
          .limit(50)
          .returns<{ id: string; nome: string }[]>()
      : semConsulta,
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
    // Os últimos lançamentos de QUALQUER mês, para o Início não abrir o mês com "nenhum lançamento". Só até hoje:
    // parcela futura não é recente.
    supabase
      .from("lancamentos")
      .select("id, data, descricao, valor, tipo, parcela_num, parcela_total, categoria_id, projeto_id")
      .eq("household_id", ctx.householdId)
      .lte("data", hoje)
      .order("data", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(RECENTES)
      .returns<LancamentoRecente[]>(),
    // A parte combinada de cada um (0020), a mesma da Divisão: a Sobra conta só a parte de quem olha. Antes da 0020 a
    // consulta falha e vale partes iguais.
    supabase
      .from("household_members")
      .select("id, parte_pct")
      .eq("household_id", ctx.householdId)
      .returns<{ id: string; parte_pct: number | null }[]>(),
    // Faturas de cartão até 7 dias (0028): auxiliar, antes dela volta vazio.
    faturasAteData(supabase, ctx.householdId, em7Dias),
  ]);
  // Compra no cartão sai da lista item a item: no Início ela aparece dentro da linha da fatura.
  const vencimentos = vencimentosTodos.filter((l) => !faturasProximas.idsDeCartao.has(l.id));
  const faturasEmDia = faturasProximas.faturas.filter((f) => f.vencimento >= hoje);
  const faturasAtrasadas = faturasProximas.faturas.filter((f) => f.vencimento < hoje);
  const somaFaturas = (fs: { total: number }[]) => fs.reduce((s, f) => s + Math.round(f.total * 100), 0) / 100;

  const categoriaPorId = new Map(unwrap(resCategorias).map((c) => [c.id, c]));

  // Sobra e saldo são de quem olha (E1): do que é da família conta a parte combinada da pessoa (partes iguais sem
  // combinada); o que é só dela conta inteiro. O gasto do mês continua mostrando tudo o que saiu.
  const partePorId = new Map((resPartes.data ?? []).map((p) => [p.id, p.parte_pct]));
  const fracao = fracaoDaParte(
    ctx.members.map((m) => ({ id: m.id, partePct: partePorId.get(m.id) ?? null })),
    ctx.memberId,
  );
  const parte = (l: { valor: number; resp_type: string }) => suaParte(l.valor, l.resp_type, fracao);
  const emFamilia = ctx.members.length > 1;
  const textoDaParte = `${(fracao * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
  const receitas = lista.filter((l) => l.tipo === "Receita");
  const receitaTotal = receitas.reduce((s, l) => s + parte(l), 0);
  const despesas = lista.filter((l) => l.tipo !== "Receita");
  const despesaTotal = despesas.reduce((s, l) => s + parte(l), 0);
  const saldo = receitaTotal - despesaTotal;
  // Sem receita lançada o "saldo" é só a despesa com sinal trocado: enganoso, então some.
  const semReceitas = receitas.length === 0;
  const aPagarItems = despesas.filter((l) => l.status_pagamento === "A Pagar");

  const recentes = unwrap(resRecentes);

  // Módulo oculto pela pessoa (Mais → Escolher módulos): o card dele some do Início; os dados continuam.
  const tarefasSemana = ver("tarefas") ? unwrap(resTarefasSemana) : [];
  // Uma tabela auxiliar nunca derruba o Início: qualquer falha na leitura (ex.: antes da 0012) esconde o card.
  const itensAComprar = !ver("mercado") || resCompras.error ? 0 : (resCompras.count ?? 0);
  const cuidadosDosPets = resPets.error ? 0 : (resPets.count ?? 0);
  const totalPets = resTotalPets.error ? 0 : (resTotalPets.data?.length ?? 0);
  const nomeDoPet = new Map((resTotalPets.data ?? []).map((p) => [p.id, p.nome]));
  const cuidadosUrgentes = resPets.error
    ? []
    : (resPets.data ?? []).map((c) => ({
        chave: `${c.pet_id}-${c.nome}-${c.proximo_em}`,
        texto: c.tipo === "racao" ? `${c.nome}: hora de comprar` : c.nome,
        pet: nomeDoPet.get(c.pet_id) ?? "Pet",
        prazo: prazoDoCuidado(c.proximo_em, hoje),
      }));
  const mostraCardPetsPlano =
    cuidadosDosPets === 0 && !resPets.error && !resTotalPets.error && (ver("pets") || totalPets > 0);
  const serie6 = linhasDaSerie ? serieMensal(linhasDaSerie, mes, ano, 6) : null;

  const projetosAtivos = unwrap(resProjetosAtivos);
  // O nome do projeto continua nos vencimentos (projetoPorId); só o card de projetos depende do módulo.
  const projetosNoInicio = ver("projetos") ? projetosAtivos : [];
  const gastoPorProjeto = new Map<string, number>();
  for (const l of gastoProjetos) {
    if (l.projeto_id) gastoPorProjeto.set(l.projeto_id, (gastoPorProjeto.get(l.projeto_id) ?? 0) + l.valor);
  }

  const vencimentosTotal = vencimentos.reduce((s, l) => s + l.valor, 0) + somaFaturas(faturasProximas.faturas);
  // Fixos que se lançam sozinhos: ligado quando existe a tabela de pulados (0011). "Novo" = lançado de um
  // fixo nos últimos 7 dias.
  // Qualquer falha na leitura desliga o recurso nesta tela (o servidor já se comporta assim): uma tabela
  // auxiliar nunca derruba o Início.
  const autoAtivo = !resPulados.error;
  const pulados = new Set((resPulados.data ?? []).map((p) => p.recorrente_id));
  const novoDesde = `${somarDias(hoje, -7)}T00:00:00-03:00`;
  const ehFixoNovo = (l: LancamentoVencimento) => autoAtivo && !!l.recorrente_id && l.created_at >= novoDesde;
  // Fixo de valor que varia (água, luz) entra com o valor do último mês: o recém-lançado pede "confira na conta".
  // O de débito automático entra já "Pago" e nunca passa pelos vencimentos (só "A Pagar"): vem do mês, à parte.
  // Uma consulta para os dois, só quando há fixo novo; se falhar, só o aviso some.
  const fixosNovosPagos = lista.filter((l) => l.status_pagamento === "Pago" && ehFixoNovo(l));
  const contasAtivas = resContas.contas.filter((c) => !c.arquivada);
  // Cheque especial (0028): conta corrente no vermelho vira aviso, com os dias sem juros que sobram no mês.
  const noVermelho = contasAtivas.filter((c) => c.tipo === "corrente" && c.saldo < 0);
  // As duas consultas que dependem do lote saem juntas, não uma depois da outra.
  const [{ data: historicoDosNovos }, diasNoVermelho] = await Promise.all([
    historicoDosFixos(supabase, ctx.householdId, [...vencimentos.filter(ehFixoNovo), ...fixosNovosPagos]),
    diasNoVermelhoPorConta(supabase, ctx.householdId, noVermelho, hoje),
  ]);
  const historicoNovos = historicoDosNovos ?? [];
  const pagosAConferir = fixosNovosPagos.filter((l) => pedeConferencia(l, historicoNovos));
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
        receitas: receitas.map((l) => ({ valor: parte(l), status: l.status_pagamento })),
        despesasLancadas: despesas.map(parte),
        fixosPendentes: fixosAtivos.filter((r) => !feitos.has(r.id) && !pulados.has(r.id)).map(parte),
        provisoesPendentes: provisoes
          .filter((p) => p.data_prevista >= inicio && p.data_prevista < fimExclusivo)
          .map(parte),
        mediaReceitas: mediaDeReceitasAnteriores(
          historicoReceitas.map((l) => ({ valor: parte(l), data: l.data })),
          visto,
        ),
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
              label="Pular este mês"
              ariaLabel={`Pular ${l.descricao} neste mês`}
              confirmMsg={`Não vou pagar “${l.descricao}” neste mês? Ele sai da lista e volta no mês que vem.`}
              okMsg="Fixo pulado neste mês."
              action={desfazerFixoDoMes.bind(null, l.id)}
            />
          )}
        </div>
      </div>
    );
  };
  // "Vence em 7 dias" mostra o que ainda vai vencer e, à parte, o atraso (de qualquer mês).
  const { atrasadas } = separarPendencias(vencimentos, aPagarItems, hoje);
  const proximas = vencimentos.filter((l) => (l.data_pagamento ?? hoje) >= hoje);
  const proximasTotal = proximas.reduce((s, l) => s + l.valor, 0) + somaFaturas(faturasEmDia);
  const qtdProximas = proximas.length + faturasEmDia.length;
  const atrasoQtd = atrasadas.qtd + faturasAtrasadas.length;
  const atrasoTotal = atrasadas.total + somaFaturas(faturasAtrasadas);
  const ate7Dias = fmtDataBR(em7Dias).slice(0, 5);
  const nomeMes = MONTH_NAMES[mes - 1].toLowerCase();
  // Gasto: no mês em andamento, só até hoje, para comparar com o mesmo trecho do mês anterior (o que já está
  // lançado para depois de hoje aparece em "Vence" e na sobra). Mês futuro não tem com o que comparar.
  const futuro = compararMes(visto, atual) > 0;
  const ateDia = emCurso ? Number(hoje.slice(8, 10)) : undefined;
  const gastoVisto = gastoAteODia(lista, visto, ateDia);
  const mesAnterior = somarMeses(visto, -1);
  const comparativo =
    futuro || !linhasDaSerie
      ? null
      : textoComparativo(gastoVisto, gastoAteODia(linhasDaSerie, mesAnterior, ateDia), mesAnterior, ateDia);
  // Sem renda nenhuma (no mês, nem nos 3 anteriores que fazem a média) a sobra seria só o gasto com o sinal
  // trocado: um negativo enganoso. Aí não há número, só o caminho para lançar a renda.
  const mostraSobra = proj !== null && proj.receitaEsperada > 0;
  const semRenda = proj ? !mostraSobra : semReceitas;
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
  const avisosCheque = noVermelho.map((c) => ({
    conta: c,
    dias: diasNoVermelho.get(c.id),
    cheque: chequeEspecial(
      {
        saldo: c.saldo,
        limite_cheque_especial: c.limite_cheque_especial == null ? null : Number(c.limite_cheque_especial),
        dias_sem_juros: c.dias_sem_juros ?? null,
      },
      diasNoVermelho.get(c.id) ?? 0,
    ),
  }));
  // Atalho para a Divisão da casa: com 2+ pessoas e alguma despesa do casal paga no mês que já diz quem pagou
  // (antes da 0020 o campo pago_por nem vem e o card não aparece).
  const temDivisao =
    ctx.members.length > 1 &&
    lista.some((l) => l.tipo === "Despesa" && l.resp_type === "casal" && l.status_pagamento === "Pago" && !!l.pago_por);

  // Convite só com vaga na família (households.max_members) e sem um convite ainda aberto.
  const temVaga = ctx.members.length < ctx.maxMembers;
  const temConvitePendente = unwrap(resConvites).some((c) => estadoDoConvite(c) === "pendente");
  const semLancarHaDias = emCurso ? diasSemLancar(recentes[0]?.data, hoje) : null;
  const checklistInicio = passosConfiguracao({
    semRenda,
    contasDisponiveis: resContas.disponivel,
    temContas: contasAtivas.length > 0,
    temSegundoMembro: ctx.members.length > 1,
    temVaga,
    temConvitePendente,
  });

  return (
    <>
      <PageHead titulo="Início">
        <MonthSelector mes={mes} ano={ano} />
      </PageHead>

      {/* Faixa de indicadores (Ψ9): a sobra em destaque, depois o gasto e o que vence — "como estamos este mês?" de
          relance. Cada um leva ao detalhe. */}
      <section className="card inicio-painel" aria-label="Resumo do mês">
        <div className="inicio-ind">
          {/* A sobra é o número-herói (MOTOR §6.1, auditoria A24): primeira, na largura toda e maior. */}
          {proj && mostraSobra ? (
            <Indicador destaque rotulo={emFamilia ? "Sua sobra do mês" : "Sobra do mês"}>
              <span className={`inicio-ind-valor ${proj.sobra >= 0 ? "positivo" : "negativo"}`}>{fmtBRL(proj.sobra)}</span>
              <span className="inicio-ind-sub">
                {proj.sobra < 0
                  ? `o mês fecha ${fmtBRL(-proj.sobra)} abaixo se nada mudar`
                  : proj.receitaEstimada > 0
                    ? "com a renda pela média dos meses anteriores"
                    : "se nada mudar até o fim do mês"}
              </span>
            </Indicador>
          ) : semRenda ? (
            <Indicador destaque rotulo="Sobra do mês" href="/lancamentos/novo?tipo=Receita">
              <span className="inicio-ind-chamada">Lance a renda para ver a sobra</span>
              <span className="inicio-ind-sub">
                {proj ? "nenhuma renda lançada nos últimos 3 meses" : `nenhuma renda lançada em ${nomeMes}`}
              </span>
            </Indicador>
          ) : (
            // Mês passado com renda: o resultado real, não projeção.
            <Indicador destaque rotulo={emFamilia ? "Seu saldo do mês" : "Saldo do mês"}>
              <span className={`inicio-ind-valor ${saldo >= 0 ? "positivo" : "negativo"}`}>{fmtBRL(saldo)}</span>
              <span className="inicio-ind-sub">receitas {fmtBRL(receitaTotal)} − despesas</span>
            </Indicador>
          )}

          <Indicador
            rotulo={emCurso ? "Gasto até hoje" : futuro ? "Já lançado no mês" : "Gasto do mês"}
            href={`/lancamentos?mes=${mes}&ano=${ano}`}
          >
            <span className="inicio-ind-valor">{fmtBRL(gastoVisto)}</span>
            <span className="inicio-ind-sub">
              {comparativo ?? (futuro ? "parcelas e contas já lançadas" : "por data do lançamento")}
            </span>
          </Indicador>

          <Indicador
            rotulo="Vence em 7 dias"
            href={vencimentos.length > 0 || faturasProximas.faturas.length > 0 ? "/lancamentos/pagar-receber" : undefined}
          >
            <span className="inicio-ind-valor">{fmtBRL(proximasTotal)}</span>
            <span className="inicio-ind-sub">
              {qtdProximas === 0
                ? `nada vence até ${ate7Dias}`
                : `${qtdProximas} ${qtdProximas === 1 ? "conta" : "contas"} até ${ate7Dias}`}
            </span>
            {atrasoQtd > 0 && (
              <span className="inicio-ind-sub forte">
                mais {fmtBRL(atrasoTotal)} em atraso ({atrasoQtd})
              </span>
            )}
          </Indicador>
        </div>

        {/* A premissa à vista (MOTOR R4, PESQUISA O7): quem vê um número sem saber de onde veio desconfia. */}
        {proj && mostraSobra && (
          <details className="ver-mais premissa">
            <summary>Como chegamos na sobra</summary>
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
                <span>{emFamilia ? "Despesas do mês (as suas e a sua parte das da família)" : "Despesas do mês (pagas e a pagar)"}</span>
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
            {emFamilia && (
              <p className="premissa-nota">
                Do que é da família, conta a sua parte: {textoDaParte}, a mesma da Divisão da casa. O que é só seu
                conta inteiro.
              </p>
            )}
            {proj.receitaEstimada > 0 && (
              <p className="premissa-nota">
                A receita estimada vem da média dos meses anteriores. Quando a receita for lançada, o número passa a
                usar o valor real.
              </p>
            )}
            {porDia !== null && (
              <p className="premissa-nota">
                Se nada mais mudar, dá cerca de {fmtBRL(porDia)} por dia nos {diasRestantesNoMes(hoje)} dias que
                faltam.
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
        )}
        {/* Um relógio por número (MOTOR R2) e o escopo à vista (Ψ12). */}
        <p className="inicio-nota">
          Gasto e sobra pela data do lançamento; vencimentos pela data de pagamento.
          {emFamilia &&
            ` O gasto inclui o que é de todos e o que é só seu; na sobra, do que é de todos conta a sua parte (${textoDaParte}).`}
        </p>
      </section>

      {/* Duas colunas no desktop: à esquerda (larga) a evolução e o que foi lançado; à direita o que pede ação e o
          que está em andamento. No celular uma coluna só, na ordem de importância (classes inicio-* no CSS). */}
      <div className="dash-grid inicio">
        <div className="dash-col">
          {/* Só com pelo menos 2 meses com movimento: um mês sozinho não é evolução. */}
          {serie6 && serie6.filter((m) => m.despesa > 0 || m.receita > 0).length >= 2 && (
            <div className="card inicio-grafico">
              <GraficoMeses serie={serie6} mes={mes} ano={ano} titulo="Últimos 6 meses" />
              <Link href={`/lancamentos/analises?mes=${mes}&ano=${ano}`} className="card-link">
                Ver análises <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          )}

          <div className="card inicio-recentes">
            <div className="card-title">Últimos lançamentos</div>
            {semLancarHaDias !== null && recentes[0] && (
              // Linha discreta como a das contas e do convite: um lembrete, não um alerta (.aviso é o toast escuro).
              <p className="inicio-discreto" style={{ flexWrap: "wrap", columnGap: 14, rowGap: 0, margin: "-4px 0 4px" }}>
                <span style={{ flexBasis: "100%" }}>
                  Faz {semLancarHaDias} dias que você não lança (o último foi em {fmtDataBR(recentes[0].data)}).
                </span>
                <Link href="/lancamentos/novo">+ Adicionar gasto</Link>
                <Link href={`/lancamentos/importar?mes=${mes}&ano=${ano}`}>Importar extrato</Link>
              </p>
            )}
            {recentes.length === 0 ? (
              <p className="list-meta">Nenhum lançamento ainda. O primeiro sai pelo botão Lançar.</p>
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
                  Ver no Extrato <ArrowRight size={16} aria-hidden />
                </Link>
              </>
            )}
          </div>

          {totalComprometido > 0 && (
            <div className="card inicio-comprometido">
              <div className="card-title">
                <CalendarRange size={18} aria-hidden />
                Já comprometido
                <span className="card-title-extra">{fmtBRL(totalComprometido)}</span>
              </div>
              <p className="list-meta">
                Parcelas, fixos e provisões dos próximos meses (os fixos contam repetindo todo mês).
              </p>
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
        </div>

        <div className="dash-col inicio-lateral">
          <div className="inicio-acao">
            {fixasPendentes.length > 0 && (
              <div className="card">
                <div className="card-title">
                  <Repeat size={18} aria-hidden />
                  Contas fixas de {nomeMes}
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
                      <ActionButton label="Lançar mesmo assim" okMsg="Fixa lançada." action={lancarRecorrente.bind(null, r.id, mes, ano)} />
                    )}
                  </div>
                ))}
                {fixasPendentes.length > 4 && <p className="list-meta">e mais {fixasPendentes.length - 4} {fixasPendentes.length - 4 === 1 ? "fixa" : "fixas"}</p>}
                {autoAtivo && (
                  <p className="list-meta">
                    Entram sozinhas até 7 dias antes do vencimento (débito automático, no dia). Já passou do
                    vencimento? Lance aqui.
                  </p>
                )}
                {fixasParaLancar.length > 0 && (
                  <div className="lote">
                    {/* Ação, não estado "pago": vai na cor da marca. */}
                    <ActionButton
                      className="row-action-btn inicio-botao"
                      label={`Lançar ${fixasParaLancar.length === 1 ? "a 1 fixa" : `as ${fixasParaLancar.length} fixas`} de ${nomeMes}`}
                      confirmMsg={`Lançar ${fixasParaLancar.length} ${fixasParaLancar.length === 1 ? "conta fixa" : "contas fixas"}, ${fmtBRL(fixasTotal)}, neste mês?`}
                      okMsg="Fixas lançadas."
                      action={lancarTodosRecorrentes.bind(null, mes, ano)}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Fixo novo que já entrou pago (débito automático) com o valor do último mês: não está nos vencimentos,
                então o aviso vira uma linha discreta que abre o lançamento para acertar o valor. */}
            {pagosAConferir.map((l) => (
              <p key={l.id} className="inicio-discreto">
                <Repeat size={16} aria-hidden />
                <Link href={`/lancamentos/${l.id}/editar?voltar=${encodeURIComponent(`/dashboard?mes=${mes}&ano=${ano}`)}`}>
                  Conferir: {l.descricao} entrou com {fmtBRL(l.valor)} (valor do último mês)
                </Link>
              </p>
            ))}

            {avisosCheque.map(({ conta, dias, cheque }) =>
              cheque ? (
                <p key={conta.id} className="inicio-discreto">
                  <TriangleAlert size={16} aria-hidden />
                  <Link href="/conta/contas">
                    {conta.nome} no vermelho: usando {fmtBRL(cheque.usado)} do cheque especial
                    {cheque.livre !== null && (cheque.livre >= 0 ? ` (sobram ${fmtBRL(cheque.livre)})` : " (passou do limite)")}
                    {cheque.diasRestantes === null
                      ? dias !== undefined
                        ? ` · ${dias} ${dias === 1 ? "dia" : "dias"} no vermelho este mês`
                        : ""
                      : cheque.diasRestantes > 0
                        ? ` · ${cheque.diasRestantes} ${cheque.diasRestantes === 1 ? "dia" : "dias"} sem juros sobrando este mês`
                        : " · os dias sem juros do mês acabaram: já corre juros"}
                  </Link>
                </p>
              ) : null,
            )}

            {(vencimentos.length > 0 || faturasProximas.faturas.length > 0) && (
              <div className="card inicio-vence">
                <div className="card-title">
                  <CalendarClock size={18} aria-hidden />
                  Vencimentos
                  <span className="card-title-extra">{fmtBRL(vencimentosTotal)}</span>
                </div>
                {/* Fatura de cartão: uma linha por cartão e vencimento; paga-se a fatura inteira na tela de cartões. */}
                {faturasProximas.faturas.map((f) => {
                  const atrasada = f.vencimento < hoje;
                  return (
                    <div key={`${f.cartaoId}-${f.vencimento}`} className="list-row venc">
                      <div className="list-main">
                        <div className="list-title">
                          <Monograma nome={f.cartao} />
                          Fatura {f.cartao}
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
                })}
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
                <div className="lote">
                  <Link href="/lancamentos/pagar-receber" className="card-link">
                    Ver tudo
                  </Link>
                  <Link href="/lancamentos/fluxo-de-caixa" className="card-link">
                    Ver o fluxo
                  </Link>
                </div>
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

            {cuidadosDosPets > 0 && (
              <div className="card">
                <div className="card-title">
                  <PawPrint size={18} aria-hidden />
                  Pets
                  <span className="card-title-extra">
                    {cuidadosDosPets === 1 ? "1 cuidado até 7 dias" : `${cuidadosDosPets} cuidados até 7 dias`}
                  </span>
                </div>
                <ul className="compra-lista" style={{ margin: "4px 0 8px" }}>
                  {cuidadosUrgentes.map((c) => (
                    <li key={c.chave} className="list-meta" style={{ padding: "2px 0" }}>
                      <strong>{c.pet}</strong> · {c.texto}
                      {c.prazo && (
                        <span className={c.prazo.nivel === "atrasado" ? "tag-atrasada" : "tag-novo"} style={{ marginLeft: 6 }}>
                          {c.prazo.texto}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
                <Link href="/pets" className="card-link">
                  Ver os cuidados <ArrowRight size={16} aria-hidden />
                </Link>
              </div>
            )}
          </div>

          <div className="inicio-planos">
            {projetosNoInicio.length > 0 && (
              <div className="card">
                <div className="card-title">
                  <FolderKanban size={18} aria-hidden />
                  Projetos ativos
                </div>
                {projetosNoInicio.slice(0, 4).map((p) => {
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
                      {/* Prazo passado e projeto ainda ativo: aviso neutro (Ψ8), sem alarme. Encerrar ou prorrogar
                          fica na tela do projeto, aonde a linha leva. */}
                      {p.data_limite && p.data_limite < hoje && (
                        <div className="list-meta">
                          Prazo era {fmtDataBR(p.data_limite)} · abra para encerrar ou prorrogar
                        </div>
                      )}
                      {p.orcamento_total > 0 && (
                        <Progresso pct={(gasto / p.orcamento_total) * 100} alerta={gasto > p.orcamento_total} />
                      )}
                    </Link>
                  );
                })}
                {projetosNoInicio.length > 4 && (
                  <Link href="/projetos" className="card-link">
                    Ver os {projetosNoInicio.length} projetos <ArrowRight size={16} aria-hidden />
                  </Link>
                )}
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
                      <div className="list-meta">
                        {textoAporte(aporteSugerido(m.valor_alvo, m.valor_atual, m.data_alvo, hoje))}
                      </div>
                    </Link>
                  );
                })}
                <Link href="/orcamento?aba=metas" className="card-link">
                  {metasAbertas.length > 3 ? `Ver as ${metasAbertas.length} metas` : "Ver metas"}{" "}
                  <ArrowRight size={16} aria-hidden />
                </Link>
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

            {mostraCardPetsPlano && (
              <div className="card">
                <div className="card-title">
                  <PawPrint size={18} aria-hidden />
                  Pets
                  {totalPets > 0 && (
                    <span className="card-title-extra">{totalPets === 1 ? "1 pet" : `${totalPets} pets`}</span>
                  )}
                </div>
                <Link href="/pets" className="card-link">
                  {totalPets > 0 ? "Ver pets" : "Cadastrar o pet da casa"} <ArrowRight size={16} aria-hidden />
                </Link>
              </div>
            )}

            {resContas.disponivel && contasAtivas.length > 0 && (
              <div className="card">
                <div className="card-title">
                  <Landmark size={18} aria-hidden />
                  Saldos
                  <span className="card-title-extra">{fmtBRL(somarSaldos(contasAtivas))}</span>
                </div>
                {contasAtivas.map((c) => (
                  <div key={c.id} className="list-row">
                    <div className="list-main">
                      <div className="list-title">
                        <Monograma nome={c.nome} />
                        {c.nome}
                      </div>
                      <div className="list-meta">
                        {nomeDoTipoConta(c.tipo)} · {c.resp_type === "casal" ? ctx.householdName : "Só minha"}
                      </div>
                    </div>
                    <span className={`list-amount${c.saldo < 0 ? " atrasada" : ""}`}>{fmtBRL(c.saldo)}</span>
                  </div>
                ))}
                <Link href="/conta/contas" className="card-link">
                  Gerenciar contas <ArrowRight size={16} aria-hidden />
                </Link>
              </div>
            )}
          </div>

          {/* Checklist de configuração com progresso dotado (1 de N já feito ao criar a família). Some sozinho quando
              renda, contas e convite já estão resolvidos. */}
          {!checklistInicio.completo && (
            <div className="card inicio-checklist">
              <div className="card-title">
                <ListChecks size={18} aria-hidden />
                Primeiros passos
                <span className="card-title-extra">
                  {checklistInicio.feitos} de {checklistInicio.total} feitos
                </span>
              </div>
              <Progresso pct={(checklistInicio.feitos / checklistInicio.total) * 100} />
              <div style={{ marginTop: 10 }}>
                {checklistInicio.passos.map((p) => (
                  <div key={p.id} className="list-row">
                    <span className="list-main" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <Check
                        size={16}
                        aria-hidden
                        style={{ color: p.feito ? "var(--casal)" : "var(--ink-3)", opacity: p.feito ? 1 : 0.35 }}
                      />
                      {p.feito || !p.href ? (
                        <span className="list-meta" style={{ textDecoration: p.feito ? "line-through" : undefined }}>
                          {p.rotulo}
                        </span>
                      ) : (
                        <Link href={p.href} className="list-title" style={{ color: "var(--teal-dk)" }}>
                          {p.rotulo}
                        </Link>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
