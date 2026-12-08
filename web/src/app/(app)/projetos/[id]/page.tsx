import type { Metadata } from "next";
import { TituloDaPagina } from "@/components/TituloDaPagina";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { ausenteNoBanco, todasAsLinhas, unwrap } from "@/lib/consulta";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { hojeSP } from "@/lib/periodo";
import { ehUuid } from "@/lib/form";
import { categoriaServeTipo } from "@/lib/lancamentos";
import { ehModelo, MODELOS, type ModeloProjeto } from "@/lib/modelos";
import {
  avisoExclusao,
  categoriaSugerida,
  gastoPorProjeto,
  modeloDaChave,
  painelDoProjeto,
  prazoPassou,
  prazoSugerido,
  SEM_GASTO,
  situacaoDasCotacoes,
  temTarefaParaConferir,
} from "@/lib/projetos";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { EscolherCotacao } from "@/components/projetos/EscolherCotacao";
import { PainelConvidadosCasamento } from "@/components/projetos/PainelConvidadosCasamento";
import { PainelSimuladorImovel } from "@/components/projetos/PainelSimuladorImovel";
import { PainelSimuladorViagem } from "@/components/projetos/PainelSimuladorViagem";
import { PainelDeDecisao } from "@/components/projetos/PainelDeDecisao";
import { Progresso } from "@/components/projetos/Progresso";
import { analisarFisicoFinanceiro, resumoConvidados, type ConvidadoGrupo } from "@/lib/convidados";
import type {
  Categoria,
  FormaPagamento,
  Lancamento,
  Projeto,
  ProjetoEtapa,
  ProjetoFornecedor,
  Tarefa,
} from "@/lib/supabase/types";
import {
  aplicarModelo,
  atualizarEtapa,
  concluirProjeto,
  criarEtapa,
  criarFornecedor,
  desfazerEscolha,
  desfazerModelo,
  editarProjeto,
  excluirEtapa,
  excluirFornecedor,
  excluirProjeto,
  prorrogarPrazo,
} from "../actions";
import { distribuirOrcamentoAutomatico } from "../convidados-actions";

type Aba = "etapas" | "fornecedores" | "lancamentos" | "convidados" | "simulador";
const ABAS: { id: Aba; label: string }[] = [
  { id: "etapas", label: "Etapas" },
  { id: "fornecedores", label: "Fornecedores" },
  { id: "lancamentos", label: "Lançamentos" },
  { id: "convidados", label: "Convidados" },
  { id: "simulador", label: "Simulador de Imóvel" },
];

type LancamentoLinha = Pick<
  Lancamento,
  | "id"
  | "data"
  | "descricao"
  | "valor"
  | "tipo"
  | "status_pagamento"
  | "data_pagamento"
  | "projeto_id"
  | "categoria_id"
  | "forma_pagamento_id"
>;
type ParcelaDeCotacao = { cotacao_id: string; status_pagamento: string; valor: number };

// Parcelas que vieram das cotações do projeto (0021), só com o que situacaoDasCotacoes usa, em páginas como os
// lançamentos do projeto. Antes da 0021 a coluna não existe ("coluna ausente"): null, e a página segue sem o bloco.
async function parcelasDasCotacoes(
  supabase: Awaited<ReturnType<typeof createClient>>,
  projetoId: string,
  householdId: string,
): Promise<ParcelaDeCotacao[] | null> {
  const sem0021 = { valor: false };
  const linhas = await todasAsLinhas<ParcelaDeCotacao>(async (de, ate) => {
    const resultado = await supabase
      .from("lancamentos")
      .select("cotacao_id, status_pagamento, valor")
      .eq("projeto_id", projetoId)
      .eq("household_id", householdId)
      .not("cotacao_id", "is", null)
      .order("id")
      .range(de, ate)
      .returns<ParcelaDeCotacao[]>();
    // 42703 = coluna cotacao_id ainda não existe (antes da 0021). Só aqui: no app inteiro ele esconderia erro real.
    if (!ausenteNoBanco(resultado.error) && resultado.error?.code !== "42703") return resultado;
    sem0021.valor = true;
    return { data: [], error: null };
  });
  return sem0021.valor ? null : linhas;
}

type TarefaDoProjeto = Pick<Tarefa, "id" | "titulo" | "status" | "prazo" | "prioridade" | "created_at" | "modelo_chave">;

// Tarefas do projeto (as que o RLS deixa ver), para o painel e para o que um modelo gerou (0022: a linha "Montado
// com o modelo" e o convite de marcar as já feitas). Cabem numa consulta (até 80 por modelo, mais as feitas à mão).
// Antes da 0022 a coluna modelo_chave não existe (42703, tratado só aqui, como a 0021 acima): lê de novo sem ela, e
// com0022 = false faz a página seguir sem nada do modelo.
async function tarefasDoProjeto(
  supabase: Awaited<ReturnType<typeof createClient>>,
  projetoId: string,
  householdId: string,
): Promise<{ tarefas: TarefaDoProjeto[]; com0022: boolean }> {
  const ler = (campos: string) =>
    supabase
      .from("tarefas")
      .select(campos)
      .eq("projeto_id", projetoId)
      .eq("household_id", householdId)
      .returns<TarefaDoProjeto[]>();
  const resultado = await ler("id, titulo, status, prazo, prioridade, created_at, modelo_chave");
  if (resultado.error?.code !== "42703") return { tarefas: unwrap(resultado), com0022: true };
  return { tarefas: unwrap(await ler("id, titulo, status, prazo, prioridade, created_at")), com0022: false };
}

// Convidados do casamento (0025): se a tabela ainda não existir no banco, trata graciosamente sem derrubar a página.
async function convidadosDoProjeto(
  supabase: Awaited<ReturnType<typeof createClient>>,
  projetoId: string,
  householdId: string,
): Promise<{ disponivel: boolean; grupos: ConvidadoGrupo[] }> {
  const resultado = await supabase
    .from("wedding_guests")
    .select("id, group_name, side, adults, children, status, dietary_notes")
    .eq("projeto_id", projetoId)
    .eq("household_id", householdId)
    .order("created_at")
    .returns<ConvidadoGrupo[]>();
  if (ausenteNoBanco(resultado.error)) return { disponivel: false, grupos: [] };
  return { disponivel: true, grupos: unwrap(resultado) };
}

const MODELOS_IDS = Object.keys(MODELOS) as ModeloProjeto[];
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

// O status da etapa é derivado do andamento físico (não há coluna de status).
function statusEtapa(pct: number): string {
  if (pct >= 100) return "Concluída";
  return pct > 0 ? "Em andamento" : "Planejada";
}

const COR_COTACAO = {
  Aprovada: "var(--casal)",
  Recusada: "var(--ink-3)",
  Pendente: "var(--amber)",
} as const;

export const metadata: Metadata = { title: "Projeto" };

export default async function ProjetoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aba?: string }>;
}) {
  const { id } = await params;
  if (!ehUuid(id)) notFound();
  const sp = await searchParams;
  const ctx = await exigirHousehold();
  const aba: Aba = ABAS.some((a) => a.id === sp.aba) ? (sp.aba as Aba) : "etapas";

  const supabase = await createClient();
  const [resProjeto, resEtapas, resFornecedores, linhas, resCategorias, resFormas, parcelas, doProjeto, convidados] =
    await Promise.all([
      supabase
        .from("projetos")
        .select("*")
        .eq("id", id)
        .eq("household_id", ctx.householdId)
        .maybeSingle<Projeto>(),
      supabase
        .from("projeto_etapas")
        .select("*")
        .eq("projeto_id", id)
        .eq("household_id", ctx.householdId)
        .order("prazo") // as geradas por um modelo nascem juntas, com o mesmo created_at
        .order("created_at")
        .returns<ProjetoEtapa[]>(),
      supabase
        .from("projeto_fornecedores")
        .select("*")
        .eq("projeto_id", id)
        .eq("household_id", ctx.householdId)
        .order("valor")
        .returns<ProjetoFornecedor[]>(),
      // Em páginas: o gasto do projeto soma todos os lançamentos ligados, e o banco corta em ~1000 sem avisar.
      todasAsLinhas<LancamentoLinha>((de, ate) =>
        supabase
          .from("lancamentos")
          .select(
            "id, data, descricao, valor, tipo, status_pagamento, data_pagamento, projeto_id, categoria_id, forma_pagamento_id",
          )
          .eq("projeto_id", id)
          .eq("household_id", ctx.householdId)
          .order("data", { ascending: false })
          .order("id")
          .range(de, ate)
          .returns<LancamentoLinha[]>(),
      ),
      // Para a folha de escolher a cotação.
      supabase
        .from("categorias")
        .select("id, nome, nivel1, nivel2")
        .eq("household_id", ctx.householdId)
        .order("nivel1")
        .order("nome")
        .returns<Pick<Categoria, "id" | "nome" | "nivel1" | "nivel2">[]>(),
      supabase
        .from("formas_pagamento")
        .select("id, nome")
        .eq("household_id", ctx.householdId)
        .order("nome")
        .returns<Pick<FormaPagamento, "id" | "nome">[]>(),
      parcelasDasCotacoes(supabase, id, ctx.householdId),
      tarefasDoProjeto(supabase, id, ctx.householdId),
      convidadosDoProjeto(supabase, id, ctx.householdId),
    ]);

  // maybeSingle: null é "não existe/não é seu" de verdade (não erro de leitura) -> 404, não boundary.
  const projeto = unwrap(resProjeto);
  if (!projeto) notFound();

  const etapas = unwrap(resEtapas);
  const fornecedores = unwrap(resFornecedores);
  const { pago, aPagar, total: gasto } = gastoPorProjeto(linhas).get(id) ?? SEM_GASTO;
  const restante = projeto.orcamento_total - gasto;
  const hoje = hojeSP();
  const passou = prazoPassou(projeto, hoje);

  // Cotações competem por "item" dentro do projeto (escolher uma recusa as outras do item).
  const grupos = new Map<string, ProjetoFornecedor[]>();
  for (const f of fornecedores) {
    const chave = f.item.trim().toLowerCase();
    grupos.set(chave, [...(grupos.get(chave) ?? []), f]);
  }

  // A cotação que vira gasto (0021); parcelas === null = migration ainda não aplicada.
  const situacaoPorItem = new Map(
    situacaoDasCotacoes(fornecedores, parcelas ?? []).map((s) => [s.item, s]),
  );
  const comParcela = new Set((parcelas ?? []).map((p) => p.cotacao_id)); // apagar soltaria o gasto da cotação
  const categoriasDeDespesa = unwrap(resCategorias).filter((c) => categoriaServeTipo(c.nivel1, "Despesa"));
  const formas = unwrap(resFormas);
  const ultimoGasto = linhas.find((l) => l.tipo === "Despesa"); // linhas vêm da data mais recente
  const categoriaPadrao = categoriaSugerida(categoriasDeDespesa, ultimoGasto?.categoria_id ?? null);
  const formaPadrao = formas.find((f) => f.id === ultimoGasto?.forma_pagamento_id)?.id ?? "";

  // Modelo aplicado (0022); geradas === null = migration ainda não aplicada, e nada do modelo aparece.
  const geradas = doProjeto.com0022 ? doProjeto.tarefas.filter((t) => !!t.modelo_chave) : null;
  const modelo = ehModelo(projeto.modelo) ? projeto.modelo : null;
  const doModelo = (chave: string | null | undefined) => !!modelo && modeloDaChave(chave) === modelo;
  const etapasDoModelo = etapas.filter((e) => doModelo(e.modelo_chave)).length;
  const tarefasDoModelo = (geradas ?? []).filter((t) => doModelo(t.modelo_chave)).length;
  // Aplicar só em projeto ativo e com prazo pela frente: com o prazo passado tudo nasceria para hoje, e a pergunta
  // de concluir ou prorrogar vem antes.
  const ofereceModelo = geradas !== null && !modelo && projeto.status === "Ativo" && !passou;
  // Painel de decisão (Fase 3): só com o que a página já leu; sem a 0021, parcelas null tira o "contratado".
  const painel = painelDoProjeto({
    cotacoes: fornecedores,
    parcelas,
    lancamentos: linhas,
    tarefas: doProjeto.tarefas,
    orcamento: projeto.orcamento_total,
    hoje,
  });

  const termometro =
    etapas.length > 0 && (pago > 0 || etapas.some((e) => e.pct_fisico > 0))
      ? analisarFisicoFinanceiro(etapas, pago, projeto.orcamento_total)
      : null;
  const temEtapaZerada = projeto.orcamento_total > 0 && etapas.some((e) => e.orcado === 0);
  const resumoConv = resumoConvidados(convidados.grupos);
  const membrosNomes = ctx.members
    .map((m) => m.profiles?.display_name?.trim())
    .filter((n): n is string => !!n);

  const ehImovel = modelo === "imovel" || /im[oó]vel|\bcasa\b|apartamento|apto|financiamento/i.test(projeto.nome);
  const ehViagem = modelo === "viagem" || /viagem|f[ée]rias|exterior|lua\s*de\s*mel|euro|trip/i.test(projeto.nome);
  const ehCasamento = modelo === "casamento" || /casamento|noivado|festa|matrim[oô]nio/i.test(projeto.nome) || convidados.grupos.length > 0;

  const abasExibidas = ABAS.filter((a) => {
    if (a.id === "simulador") return ehImovel || ehViagem || sp.aba === "simulador";
    if (a.id === "convidados") return ehCasamento || sp.aba === "convidados";
    return true;
  }).map((a) => {
    if (a.id !== "simulador") return a;
    if (ehViagem && !ehImovel) return { ...a, label: "Simulador de Viagem" };
    if (!ehImovel && !ehViagem) return { ...a, label: "Simuladores" };
    return a;
  });

  return (
    <>
      <TituloDaPagina>{projeto.nome}</TituloDaPagina>
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 16 }}>
              {projeto.icone} {projeto.nome}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
              {projeto.resp_type === "casal" ? ctx.householdName : "Só eu"}
              {projeto.status === "Concluído" && " · Concluído"}
              {projeto.data_limite && !passou && ` · até ${fmtDataBR(projeto.data_limite)}`}
            </div>
          </div>
          <Link href="/projetos" className="row-action-btn" style={{ alignSelf: "flex-start" }}>
            Voltar
          </Link>
        </div>
      </div>

      {/* Logo depois do nome, o que precisa de vocês agora; os números e a gestão do projeto vêm em seguida. */}
      <PainelDeDecisao painel={painel} projetoId={id} />

      {/* Termômetro Físico × Financeiro (Regra de Ouro da Reforma §3.2): alerta quando o pagamento corre na frente da entrega */}
      {termometro && (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Termômetro Físico × Financeiro</div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: termometro.alertaAdiantamento ? "var(--amber)" : "var(--casal)",
              }}
            >
              {termometro.alertaAdiantamento ? "Pagamento adiantado" : "Ritmo equilibrado"}
            </div>
          </div>
          <div className="kpi-grid" style={{ marginTop: 10, marginBottom: 8 }}>
            <div className="kpi">
              <div className="kpi-label">Entrega física</div>
              <div className="kpi-val">{termometro.pctFisicoMedio}%</div>
              <div className="kpi-sub">Avanço das etapas</div>
            </div>
            <div className={`kpi ${termometro.alertaAdiantamento ? "amber" : ""}`}>
              <div className="kpi-label">Financeiro pago</div>
              <div className="kpi-val">{termometro.pctFinanceiroPago}%</div>
              <div className="kpi-sub">{fmtBRL(pago)} desembolsados</div>
            </div>
          </div>
          <p className="list-meta" style={{ margin: 0 }}>
            {termometro.alertaAdiantamento
              ? `Atenção: o valor já pago (${termometro.pctFinanceiroPago}%) está ${termometro.descolamentoPct} pontos à frente da obra pronta (${termometro.pctFisicoMedio}%). Evite novos adiantamentos antes da entrega das etapas.`
              : `O desembolso (${termometro.pctFinanceiroPago}%) acompanha o andamento físico (${termometro.pctFisicoMedio}%).`}
          </p>
        </div>
      )}

      <div className="card">
        {/* Gasto = pago + a pagar, separados: o "a pagar" já está comprometido, mas ainda não saiu. */}
        <div className="kpi-grid" style={{ marginBottom: 0 }}>
          <div className="kpi">
            <div className="kpi-label">Pago</div>
            <div className="kpi-val">{fmtBRL(pago)}</div>
          </div>
          <div className={`kpi ${aPagar > 0 ? "amber" : ""}`}>
            <div className="kpi-label">A pagar</div>
            <div className="kpi-val">{fmtBRL(aPagar)}</div>
          </div>
          <div className="kpi full">
            <div className="kpi-label">{restante < 0 ? "Acima do orçamento" : "Falta"}</div>
            <div className="kpi-val">
              {projeto.orcamento_total > 0 ? fmtBRL(Math.abs(restante)) : "—"}
            </div>
            <div className="kpi-sub">
              {projeto.orcamento_total > 0
                ? `Gasto ${fmtBRL(gasto)}, ${Math.round((gasto / projeto.orcamento_total) * 100)}% de ${fmtBRL(projeto.orcamento_total)}`
                : "Sem orçamento: defina em Editar projeto"}
            </div>
          </div>
        </div>
        {projeto.orcamento_total > 0 && (
          <Progresso pct={(gasto / projeto.orcamento_total) * 100} alerta={restante < 0} />
        )}

        {/* Prazo que passou: a pergunta vem com as duas saídas à mão (o cartão da lista traz para cá, #prazo). */}
        {passou && projeto.data_limite && (
          <div id="prazo" style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--card-bd)" }}>
            <p style={{ fontSize: 14, margin: "0 0 10px" }}>
              O prazo passou em {fmtDataBR(projeto.data_limite)}. Concluir ou prorrogar?
            </p>
            <ActionButton
              className="row-action-btn pago"
              label="Concluir projeto"
              action={concluirProjeto.bind(null, id)}
            />
            <ActionForm action={prorrogarPrazo.bind(null, id)} style={{ marginTop: 12 }}>
              <label className="form-label" htmlFor="prazo-nova">
                Ou prorrogar até
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <input id="prazo-nova" name="dataLimite" type="date" min={hoje} required className="form-control" />
                <button type="submit" className="row-action-btn" style={{ flexShrink: 0 }}>
                  Prorrogar prazo
                </button>
              </div>
            </ActionForm>
          </div>
        )}

        {/* Modelo: o que ele montou fica à vista, com Desfazer (Ψ1, Ψ12); sem modelo, aplicar um a partir do prazo. */}
        {geradas !== null && modelo && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--card-bd)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <p style={{ fontSize: 13, margin: 0, minWidth: 0 }}>
                Montado com o modelo {MODELOS[modelo].nome} · {plural(etapasDoModelo, "etapa", "etapas")} e{" "}
                {plural(tarefasDoModelo, "tarefa", "tarefas")}
              </p>
              <ActionButton
                label="Desfazer"
                confirmMsg="Desfazer o modelo? Saem as etapas e tarefas geradas que ninguém mexeu; o que vocês marcaram ou editaram fica."
                action={desfazerModelo.bind(null, id)}
              />
            </div>
            {/* Prazo que caía antes do dia de aplicar virou esse dia: é provável que já tenha sido feito (Ψ7). */}
            {temTarefaParaConferir(geradas) && (
              <>
                <p className="form-hint">Algumas já devem estar feitas: marque as que vocês já fizeram.</p>
                <Link href="/tarefas" className="card-link">
                  Ver tarefas
                </Link>
              </>
            )}
          </div>
        )}
        {ofereceModelo && !projeto.data_limite && (
          <p className="form-hint">Defina o prazo do projeto para aplicar um modelo.</p>
        )}
        {ofereceModelo && projeto.data_limite && (
          <details style={{ marginTop: 12 }}>
            <summary style={{ fontWeight: 600, fontSize: 12, cursor: "pointer", color: "var(--ink-2)" }}>
              Aplicar modelo
            </summary>
            <ActionForm action={aplicarModelo.bind(null, id)} style={{ marginTop: 12 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="mod-modelo">
                  Modelo
                </label>
                {/* Projeto criado pelo atalho antigo (só nome e ícone) já vem com o modelo do ícone marcado. */}
                <select
                  id="mod-modelo"
                  name="modelo"
                  required
                  defaultValue={MODELOS_IDS.find((m) => MODELOS[m].icone === projeto.icone) ?? ""}
                  className="form-control"
                >
                  <option value="" disabled>
                    Escolha
                  </option>
                  {MODELOS_IDS.map((m) => (
                    <option key={m} value={m}>
                      {MODELOS[m].icone} {MODELOS[m].nome} · {MODELOS[m].etapas.length} etapas e{" "}
                      {MODELOS[m].tarefas.length} tarefas
                    </option>
                  ))}
                </select>
                <p className="form-hint">
                  Conta para trás a partir do prazo do projeto ({fmtDataBR(projeto.data_limite)}); dá para desfazer.
                </p>
              </div>
              <button type="submit" className="btn-submit">
                Aplicar modelo
              </button>
            </ActionForm>
          </details>
        )}

        <details style={{ marginTop: 12 }}>
          <summary style={{ fontWeight: 600, fontSize: 12, cursor: "pointer", color: "var(--ink-2)" }}>
            Editar projeto
          </summary>
          <ActionForm action={editarProjeto.bind(null, id)} style={{ marginTop: 12 }}>
            <p style={{ fontSize: 12, color: "var(--ink-3)", margin: "0 0 12px" }}>
              O responsável ({ctx.householdName} ou só eu) não muda; para trocar, crie outro projeto.
            </p>
            <div className="form-group">
              <label className="form-label" htmlFor="ed-nome">
                Nome
              </label>
              <input
                id="ed-nome"
                name="nome"
                required
                maxLength={80}
                defaultValue={projeto.nome}
                className="form-control"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="ed-icone">
                Ícone
              </label>
              <input
                id="ed-icone"
                name="icone"
                maxLength={8}
                defaultValue={projeto.icone}
                className="form-control"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="ed-orcamento">
                Orçamento total (R$)
              </label>
              <input
                id="ed-orcamento"
                name="orcamento"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0,00"
                defaultValue={projeto.orcamento_total.toFixed(2).replace(".", ",")}
                className="form-control"
              />
            </div>
            {/* Só depois da 0036 (a coluna vem no select "*"): antes, o campo nem vai e a edição não mexe nele. */}
            {"data_inicio" in projeto && (
              <div className="form-group">
                <label className="form-label" htmlFor="ed-inicio">
                  Começa em <span>(opcional)</span>
                </label>
                <input
                  id="ed-inicio"
                  name="dataInicio"
                  type="date"
                  defaultValue={projeto.data_inicio ?? ""}
                  aria-describedby="ed-inicio-dica"
                  className="form-control"
                />
                <p id="ed-inicio-dica" className="form-hint">
                  Com início e data limite, o gasto feito nesse período pergunta “Faz parte deste projeto?” ao lançar.
                </p>
              </div>
            )}
            <div className="form-group">
              <label className="form-label" htmlFor="ed-limite">
                Data limite <span>(opcional)</span>
              </label>
              <input
                id="ed-limite"
                name="dataLimite"
                type="date"
                defaultValue={projeto.data_limite ?? ""}
                className="form-control"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="ed-status">
                Status
              </label>
              <select id="ed-status" name="status" defaultValue={projeto.status} className="form-control">
                <option value="Ativo">Ativo</option>
                <option value="Concluído">Concluído</option>
              </select>
            </div>
            <button type="submit" className="btn-submit">
              Salvar alterações
            </button>
          </ActionForm>
        </details>

        {/* Excluir só aqui, recolhido e com confirmação que diz o que vai junto (antes ficava em cada cartão da lista). */}
        <details style={{ marginTop: 12 }}>
          <summary style={{ fontWeight: 600, fontSize: 12, cursor: "pointer", color: "var(--ink-2)" }}>
            Opções
          </summary>
          <div className="row-actions">
            <ActionButton
              className="row-action-btn excluir"
              label="Excluir projeto"
              confirmMsg={avisoExclusao(projeto.nome, {
                etapas: etapas.length,
                cotacoes: fornecedores.length,
                lancamentos: linhas.length,
              })}
              action={excluirProjeto.bind(null, id)}
            />
          </div>
        </details>
      </div>

      <nav className="plan-pill-bar" aria-label="Seções do projeto">
        {abasExibidas.map((a) => (
          <Link
            key={a.id}
            aria-current={a.id === aba ? "page" : undefined}
            href={`/projetos/${id}?aba=${a.id}`}
            className={`plan-pill${a.id === aba ? " active" : ""}`}
          >
            {a.id === "convidados" && resumoConv.totalPessoas > 0
              ? `Convidados (${resumoConv.confirmadosPessoas}/${resumoConv.totalPessoas})`
              : a.label}
          </Link>
        ))}
      </nav>

      {aba === "etapas" && (
        <>
          {temEtapaZerada && (
            <div className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>Etapas sem orçamento definido</div>
                  <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
                    Rateie {fmtBRL(projeto.orcamento_total)} proporcionalmente entre as etapas em 1 toque.
                  </div>
                </div>
                <ActionButton
                  className="row-action-btn pago"
                  label="Distribuir orçamento entre as etapas automaticamente"
                  okMsg="Orçamento distribuído entre as etapas."
                  action={distribuirOrcamentoAutomatico.bind(null, id)}
                />
              </div>
            </div>
          )}

          {etapas.length === 0 ? (
            <div className="empty">
              <p>Nenhuma etapa ainda. Quebre o projeto em etapas e acompanhe o andamento de cada uma.</p>
            </div>
          ) : (
            etapas.map((e) => (
              <div className="card" key={e.id}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{e.nome}</div>
                    <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
                      {statusEtapa(e.pct_fisico)}
                      {e.prazo && ` · até ${fmtDataBR(e.prazo)}`}
                      {e.prazo && prazoSugerido(e.modelo_chave) && (
                        <span style={{ fontSize: 12 }}> (prazo sugerido)</span>
                      )}
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontWeight: 800, fontSize: 15 }}>{fmtBRL(e.orcado)}</div>
                    <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{e.pct_fisico}% pronto</div>
                  </div>
                </div>
                <Progresso pct={e.pct_fisico} />
                <ActionForm action={atualizarEtapa.bind(null, e.id)} style={{ marginTop: 8 }}>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      name="pct"
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      inputMode="numeric"
                      required
                      aria-label="Andamento (%)"
                      defaultValue={e.pct_fisico}
                      className="form-control"
                    />
                    <button type="submit" className="row-action-btn pago">
                      Atualizar %
                    </button>
                  </div>
                </ActionForm>
                <div className="row-actions">
                  <ActionButton
                    className="row-action-btn excluir"
                    label="Excluir"
                    confirmMsg="Excluir esta etapa?"
                    action={excluirEtapa.bind(null, e.id)}
                  />
                </div>
              </div>
            ))
          )}

          <details className="card" open={etapas.length === 0}>
            <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova etapa</summary>
            <ActionForm action={criarEtapa.bind(null, id)} resetOnSuccess style={{ marginTop: 14 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="et-nome">
                  Nome
                </label>
                <input id="et-nome" name="nome" required maxLength={80} className="form-control" />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="et-orcado">
                  Orçado (R$)
                </label>
                <input
                  id="et-orcado"
                  name="orcado"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  className="form-control"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="et-prazo">
                  Prazo <span>(opcional)</span>
                </label>
                <input id="et-prazo" name="prazo" type="date" className="form-control" />
              </div>
              <button type="submit" className="btn-submit">
                Salvar etapa
              </button>
            </ActionForm>
          </details>
        </>
      )}

      {aba === "fornecedores" && (
        <>
          {grupos.size === 0 ? (
            <div className="empty">
              <p>Nenhuma cotação ainda. Cadastre as propostas por item e escolha uma: ela vira os pagamentos do projeto.</p>
            </div>
          ) : (
            [...grupos.entries()].map(([chave, cotacoes]) => {
              const s = situacaoPorItem.get(chave);
              // Dá para escolher enquanto nada do item está em curso: nenhuma parcela a pagar e nenhuma Aprovada. O
              // pago de uma escolha desfeita não impede (fica no projeto, ligado à cotação antiga).
              const podeEscolher = !!s && s.parcelasAPagar === 0 && !cotacoes.some((c) => c.status === "Aprovada");
              const parcelasDoItem = s ? s.parcelasAPagar + s.parcelasPagas : 0;

              return (
                // id: âncora do "Para decidir" do painel (a 1ª cotação do item, a mesma que painelDoProjeto usa).
                <div className="card painel-ancora" key={chave} id={`item-${cotacoes[0].id}`}>
                  <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>{cotacoes[0].item}</div>
                  {cotacoes.map((f) => {
                    const escolhida = parcelas !== null && !podeEscolher && s?.escolhida === f.id;
                    const aprovada = f.status === "Aprovada";
                    const escolher = parcelas !== null && podeEscolher && !comParcela.has(f.id);
                    const desfazer = escolhida && aprovada;
                    const excluir = !comParcela.has(f.id);
                    let aviso: string | null = null;
                    if (escolhida && s && !aprovada) {
                      // desfeita, mas a parcela com comprovante ficou (desfazer não apaga comprovante)
                      aviso = "Há parcela a pagar com comprovante: marque como paga ou exclua a parcela no Extrato.";
                    } else if (escolhida && parcelasDoItem === 0) {
                      // aprovada pelo botão antigo, antes da 0021: sem pagamentos gerados
                      aviso = "Aprovada sem parcelas: desfaça para escolher de novo e gerar os pagamentos.";
                    } else if (escolhida && s) {
                      const quanto = s.parcelasAPagar > 0 ? `${fmtBRL(s.valorAPagar)} a pagar` : "tudo pago";
                      aviso = `Virou gasto: ${parcelasDoItem} ${parcelasDoItem === 1 ? "parcela" : "parcelas"} · ${quanto}`;
                    } else if (podeEscolher && comParcela.has(f.id)) {
                      // a RPC não deixa a mesma cotação virar gasto duas vezes
                      aviso = "Já teve pagamento: para voltar a ela, cadastre a cotação de novo.";
                    }

                    return (
                      <div key={f.id} style={{ padding: "8px 0", borderTop: "1px solid rgba(110,98,94,0.12)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 13 }}>{f.fornecedor}</div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: COR_COTACAO[f.status] }}>
                              {f.status}
                            </div>
                          </div>
                          <div style={{ fontWeight: 800, fontSize: 15, flexShrink: 0 }}>{fmtBRL(f.valor)}</div>
                        </div>
                        {aviso && (
                          <p className="list-meta" style={{ margin: "6px 0 0" }}>
                            {aviso}
                          </p>
                        )}
                        {(escolher || desfazer || excluir) && (
                          <div className="row-actions" style={{ marginTop: 8, paddingTop: 8 }}>
                            {escolher && (
                              <EscolherCotacao
                                cotacao={{ id: f.id, item: f.item, fornecedor: f.fornecedor, valor: f.valor }}
                                categorias={categoriasDeDespesa}
                                formas={formas}
                                etapas={etapas}
                                categoriaPadrao={categoriaPadrao}
                                formaPadrao={formaPadrao}
                                hoje={hoje}
                              />
                            )}
                            {desfazer && (
                              <ActionButton
                                label="Desfazer"
                                confirmMsg="Desfazer a escolha? As parcelas ainda a pagar saem; o que já foi pago fica no projeto."
                                action={desfazerEscolha.bind(null, f.id)}
                              />
                            )}
                            {excluir && (
                              <ActionButton
                                className="row-action-btn excluir"
                                label="Excluir"
                                confirmMsg="Excluir esta cotação?"
                                action={excluirFornecedor.bind(null, f.id)}
                              />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {parcelas === null && (
                    <p className="list-meta" style={{ margin: "6px 0 0" }}>
                      Falta aplicar a migration 0021 (veja o README).
                    </p>
                  )}
                </div>
              );
            })
          )}

          <details className="card" open={fornecedores.length === 0}>
            <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova cotação</summary>
            <ActionForm action={criarFornecedor.bind(null, id)} resetOnSuccess style={{ marginTop: 14 }}>
              <div className="form-group">
                <label className="form-label" htmlFor="fo-item">
                  Item cotado <span>(cotações do mesmo item competem)</span>
                </label>
                <input
                  id="fo-item"
                  name="item"
                  required
                  maxLength={80}
                  placeholder="Ex: Mármore da cozinha"
                  className="form-control"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="fo-fornecedor">
                  Fornecedor
                </label>
                <input id="fo-fornecedor" name="fornecedor" required maxLength={80} className="form-control" />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="fo-valor">
                  Valor (R$)
                </label>
                <input
                  id="fo-valor"
                  name="valor"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  required
                  className="form-control"
                />
              </div>
              <button type="submit" className="btn-submit">
                Salvar cotação
              </button>
            </ActionForm>
          </details>
        </>
      )}

      {aba === "lancamentos" && (
        <div className="card">
          {linhas.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--grey)", margin: 0 }}>
              Nenhum lançamento ligado. Ao criar um lançamento, escolha este projeto no campo
              &quot;Projeto&quot; (o responsável precisa ser o mesmo do projeto).
            </p>
          ) : (
            linhas.map((l) => (
              <Link
                key={l.id}
                href={`/lancamentos/${l.id}/editar?voltar=${encodeURIComponent(`/projetos/${id}?aba=lancamentos`)}`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "8px 0",
                  borderBottom: "1px solid rgba(110,98,94,0.12)",
                  fontSize: 13,
                  color: "inherit",
                  textDecoration: "none",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{l.descricao}</div>
                  <div style={{ fontSize: 12, color: "var(--grey)" }}>{fmtDataBR(l.data)}</div>
                </div>
                <div
                  style={{
                    fontWeight: 700,
                    color: l.tipo === "Receita" ? "var(--receita-txt)" : undefined,
                    flexShrink: 0,
                  }}
                >
                  {l.tipo === "Receita" ? "+" : "−"}
                  {fmtBRL(l.valor)}
                </div>
              </Link>
            ))
          )}
        </div>
      )}

      {aba === "convidados" && (
        <PainelConvidadosCasamento
          projetoId={id}
          orcamentoTotal={projeto.orcamento_total}
          grupos={convidados.grupos}
          membrosNomes={membrosNomes}
          disponivel={convidados.disponivel}
        />
      )}

      {aba === "simulador" && (
        <>
          {(ehImovel || (!ehImovel && !ehViagem)) && (
            <PainelSimuladorImovel orcamentoTotalPadrao={projeto.orcamento_total || 400000} />
          )}
          {(ehViagem || (!ehImovel && !ehViagem)) && (
            <PainelSimuladorViagem orcamentoTotalPadrao={projeto.orcamento_total || 15000} />
          )}
        </>
      )}
    </>
  );
}
