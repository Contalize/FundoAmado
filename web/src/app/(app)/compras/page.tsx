import type { Metadata } from "next";
import { PageHead } from "@/components/PageHead";
import Link from "next/link";
import { ChevronDown, ShoppingCart, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { ausenteNoBanco, unwrap } from "@/lib/consulta";
import {
  agruparPorSecao,
  categoriaDoMercado,
  itensAcabando,
  itensFrequentes,
  normalizar,
  situacaoDoMercado,
  somarPrecos,
  ultimaCompra,
  type ItemDeHistorico,
} from "@/lib/compras";
import { categoriaServeTipo } from "@/lib/lancamentos";
import { periodoAtual, rangeDoMes } from "@/lib/periodo";
import { ehUuid } from "@/lib/form";
import { fmtBRL, MONTH_NAMES } from "@/lib/format";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { AdicionarItem } from "@/components/compras/AdicionarItem";
import { AtualizarSozinha } from "@/components/compras/AtualizarSozinha";
import { ItemDaLista } from "@/components/compras/ItemDaLista";
import { TelaAcesa } from "@/components/compras/TelaAcesa";
import type { Categoria, ItemCompra, ListaCompras } from "@/lib/supabase/types";
import { criarLista, excluirLista, fecharCompra, limparComprados, repetirUltimaCompra } from "./actions";

function NovaLista({ padrao }: { padrao?: string }) {
  return (
    <ActionForm action={criarLista} resetOnSuccess style={{ marginTop: 14 }}>
      <div className="form-group">
        <label className="form-label" htmlFor="nova-lista-nome">
          Nome da lista
        </label>
        <input
          id="nova-lista-nome"
          name="nome"
          className="form-control"
          defaultValue={padrao}
          placeholder="Ex.: Mercado, Farmácia, Casa"
          maxLength={60}
          autoComplete="off"
          required
        />
      </div>
      <button type="submit" className="btn-submit">
        Criar lista
      </button>
    </ActionForm>
  );
}

interface Mercado {
  orcado: number;
  gasto: number;
}

// Orçamento da categoria do mercado × o que já foi gasto no mês, numa faixa curta (a lista é o que importa), e
// como fica depois desta lista (se os itens têm preço). Sem orçamento e sem gasto, nem aparece.
function LinhaDoMercado({ mercado, estimado, mes }: { mercado: Mercado; estimado: number; mes: number }) {
  const { orcado, gasto } = mercado;
  if (orcado <= 0 && gasto <= 0) return null;
  const s = situacaoDoMercado(orcado, gasto, estimado);
  const nomeDoMes = MONTH_NAMES[mes - 1].toLowerCase();
  return (
    <div className="compra-mercado">
      <p className="compra-mercado-linha">
        <Wallet size={16} aria-hidden />
        <span>
          Mercado em {nomeDoMes}: <strong>{fmtBRL(gasto)}</strong>
          {orcado > 0 && ` de ${fmtBRL(orcado)}`}
          {orcado > 0 && (
            <span className={s.estourou ? "atrasada" : undefined}>
              {s.estourou ? ` · passou ${fmtBRL(-s.restante)}` : ` · restam ${fmtBRL(s.restante)}`}
            </span>
          )}
        </span>
        <Link href="/orcamento?aba=orcamento" className="compra-mercado-link">
          {orcado > 0 ? "Orçamento" : "Definir orçamento"}
        </Link>
      </p>
      {orcado > 0 && (
        <div
          className="budget-bar compra-orcamento"
          role="img"
          aria-label={`${s.pct.toFixed(0)}% do orçamento do mercado já foi gasto`}
        >
          <div className="budget-fill casal" style={{ width: `${s.pct}%`, background: s.estourou ? "var(--red)" : undefined }} />
          {estimado > 0 && (
            <div className="budget-fill estimado" style={{ width: `${Math.max(0, s.pctComLista - s.pct)}%` }} />
          )}
        </div>
      )}
      {orcado > 0 && estimado > 0 && (
        <p className={`list-meta${s.estouraComLista ? " atrasada" : ""}`}>
          {s.estouraComLista
            ? `Esta lista (≈ ${fmtBRL(estimado)}) passa ${fmtBRL(-s.aposALista)} do orçamento.`
            : `Esta lista (≈ ${fmtBRL(estimado)}) ainda deixa ${fmtBRL(s.aposALista)}.`}
        </p>
      )}
    </div>
  );
}

export const metadata: Metadata = { title: "Lista de compras" };

export default async function ComprasPage({ searchParams }: { searchParams: Promise<{ lista?: string }> }) {
  const ctx = await exigirHousehold();
  const sp = await searchParams;
  const supabase = await createClient();

  const resListas = await supabase
    .from("listas_compras")
    .select("*")
    .eq("household_id", ctx.householdId)
    .order("created_at")
    .returns<ListaCompras[]>();

  // Antes da 0012 as tabelas não existem: avisa em vez de quebrar a tela.
  if (ausenteNoBanco(resListas.error)) {
    return (
      <>
        <PageHead titulo="Mercado" />
        <div className="card">
          <p style={{ fontWeight: 700 }}>A lista de compras ainda não está disponível.</p>
          <p style={{ marginTop: 6, fontSize: 14, color: "var(--ink-3)" }}>
            Falta aplicar a migration 0012 no banco (veja o README).
          </p>
        </div>
      </>
    );
  }

  const listas = unwrap(resListas);
  const atual = (ehUuid(sp.lista) ? listas.find((l) => l.id === sp.lista) : undefined) ?? listas[0];

  if (!atual) {
    return (
      <>
        <PageHead titulo="Mercado" />
        <div className="card">
          <div className="card-title">
            <ShoppingCart size={18} aria-hidden /> Crie a primeira lista
          </div>
          <p style={{ fontSize: 14, color: "var(--ink-3)" }}>
            Todos da família veem a mesma lista, e ela se atualiza para todos.
          </p>
          <NovaLista padrao="Mercado" />
        </div>
      </>
    );
  }

  const hoje = periodoAtual();
  const [resItens, resHistorico, resArquivados, resCategorias] = await Promise.all([
    supabase
      .from("itens_compra")
      .select("*")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", atual.id)
      .is("arquivado_em", null)
      .order("created_at")
      .returns<ItemCompra[]>(),
    supabase
      .from("itens_compra")
      .select("nome, secao, comprado_em")
      .eq("household_id", ctx.householdId)
      .order("created_at", { ascending: false })
      .limit(400)
      .returns<(ItemDeHistorico & { comprado_em: string | null })[]>(),
    // Só para "Repetir a última compra" (a lista tem que estar vazia para o botão aparecer).
    supabase
      .from("itens_compra")
      .select("id, arquivado_em")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", atual.id)
      .not("arquivado_em", "is", null)
      .order("arquivado_em", { ascending: false })
      .limit(200)
      .returns<{ id: string; arquivado_em: string | null }[]>(),
    supabase
      .from("categorias")
      .select("id, nome, nivel1")
      .eq("household_id", ctx.householdId)
      .returns<Pick<Categoria, "id" | "nome" | "nivel1">[]>(),
  ]);
  const itens = unwrap(resItens);
  const pendentes = itens.filter((i) => !i.comprado_em);
  const noCarrinho = itens.filter((i) => i.comprado_em);
  const historico = unwrap(resHistorico);
  const naLista = itens.map((i) => i.nome);
  const acabando = itensAcabando(historico, naLista, new Date());
  // O que já aparece em "Pode estar acabando" não se repete nos frequentes.
  const frequentes = itensFrequentes(historico, [...naLista, ...acabando.map((a) => a.nome)]);
  // Com item no carrinho e item a comprar, a compra está acontecendo: a lista vem antes das sugestões e a tela
  // não apaga.
  const comprando = noCarrinho.length > 0 && pendentes.length > 0;
  const ultima = ultimaCompra(unwrap(resArquivados));

  // Orçamento e gasto do mês na categoria do mercado (o que a família vê: o RLS já tira o individual do outro).
  // É um card auxiliar: se qualquer leitura dele falhar, ele some (nunca um número errado) e a lista segue.
  const categoriaMercado = resCategorias.error
    ? undefined
    : categoriaDoMercado((resCategorias.data ?? []).filter((c) => categoriaServeTipo(c.nivel1, "Despesa")));
  let mercado: Mercado | null = null;
  if (categoriaMercado) {
    const { inicio, fimExclusivo } = rangeDoMes(hoje.mes, hoje.ano);
    const [resOrcamento, resGasto] = await Promise.all([
      supabase
        .from("orcamentos")
        .select("valor")
        .eq("household_id", ctx.householdId)
        .eq("categoria_id", categoriaMercado)
        .maybeSingle<{ valor: number }>(),
      supabase
        .from("lancamentos")
        .select("valor")
        .eq("household_id", ctx.householdId)
        .eq("tipo", "Despesa")
        .eq("categoria_id", categoriaMercado)
        .gte("data", inicio)
        .lt("data", fimExclusivo)
        .returns<{ valor: number }[]>(),
    ]);
    if (!resOrcamento.error && !resGasto.error) {
      mercado = {
        orcado: resOrcamento.data?.valor ?? 0,
        gasto: Math.round((resGasto.data ?? []).reduce((soma, l) => soma + l.valor, 0) * 100) / 100,
      };
    }
  }
  // Preço (0013) é opcional: o total soma só quem tem preço e diz quantos itens entraram na conta.
  const comPreco = itens.filter((i) => i.preco != null).length;
  const totalCarrinho = somarPrecos(noCarrinho);

  return (
    <>
      <PageHead titulo="Mercado" />
      <AtualizarSozinha />
      <TelaAcesa ativa={comprando} />

      {/* Com uma lista só, a pílula repetia o título ("Mercado" sob "Mercado"): só aparece para trocar de lista. */}
      {/* Uma lista só chamada "Mercado" repetiria o título; com outro nome ("Farmácia"), a pílula mostra qual é. */}
      {(listas.length > 1 || normalizar(atual.nome) !== "mercado") && (
        <div className="chips compra-listas" role="navigation" aria-label="Listas de compras">
          {listas.map((l) => (
            <Link
              key={l.id}
              href={`/compras?lista=${l.id}`}
              className="chip"
              aria-current={l.id === atual.id ? "true" : undefined}
            >
              {l.nome}
            </Link>
          ))}
        </div>
      )}

      <AdicionarItem
        key={atual.id}
        listaId={atual.id}
        acabando={acabando}
        frequentes={frequentes}
        recolherSugestoes={comprando}
      />

      <p className="compra-resumo">
        {pendentes.length} a comprar · {noCarrinho.length} no carrinho
        {comPreco > 0 && (
          <>
            {" "}
            · <strong>{fmtBRL(somarPrecos(itens))}</strong> estimados
            {comPreco < itens.length && ` (${comPreco} de ${itens.length} itens com preço)`}
          </>
        )}
      </p>

      {mercado && <LinhaDoMercado mercado={mercado} estimado={somarPrecos(itens)} mes={hoje.mes} />}

      {itens.length === 0 && (
        <div className="empty">
          <div className="empty-icon">
            <ShoppingCart size={54} aria-hidden />
          </div>
          <p>A lista está vazia. Adicione o primeiro item acima.</p>
          {ultima.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <ActionButton
                className="row-action-btn pago"
                label={`Repetir a última compra (${ultima.length} ${ultima.length === 1 ? "item" : "itens"})`}
                action={repetirUltimaCompra.bind(null, atual.id)}
              />
            </div>
          )}
        </div>
      )}

      <div className="compra-secoes">
        {agruparPorSecao(pendentes).map((grupo) => (
          <section key={grupo.secao} className="card compra-grupo">
            <h2 className="compra-secao">
              {grupo.secao} <span>{grupo.itens.length}</span>
            </h2>
            <ul className="compra-lista">
              {grupo.itens.map((i) => (
                <ItemDaLista key={i.id} item={i} />
              ))}
            </ul>
          </section>
        ))}
      </div>

      {noCarrinho.length > 0 && (
        <section className="card compra-grupo">
          {/* Recolhido: o que já foi pego sai da frente. Abre para desmarcar ou conferir. */}
          <details className="compra-carrinho">
            <summary>
              <h2 className="compra-secao">
                No carrinho <span>{noCarrinho.length}</span>
                {totalCarrinho > 0 && <span className="compra-total">{fmtBRL(totalCarrinho)}</span>}
                <ChevronDown size={16} className="compra-carrinho-seta" aria-hidden />
              </h2>
            </summary>
            <ul className="compra-lista">
              {noCarrinho.map((i) => (
                <ItemDaLista key={i.id} item={i} />
              ))}
            </ul>
          </details>
          <div className="row-actions">
            <ActionButton
              className="row-action-btn pago"
              label="Fechar compra e lançar o gasto"
              action={fecharCompra.bind(null, atual.id)}
            />
            <ActionButton label="Só limpar" action={limparComprados.bind(null, atual.id)} />
          </div>
        </section>
      )}

      <details className="card">
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova lista</summary>
        <NovaLista />
      </details>

      <details className="card">
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Opções desta lista</summary>
        <div className="row-actions">
          <ActionButton
            className="row-action-btn excluir"
            label="Excluir lista"
            confirmMsg={`Excluir a lista "${atual.nome}" e todos os itens dela?`}
            action={excluirLista.bind(null, atual.id)}
          />
        </div>
      </details>
    </>
  );
}
