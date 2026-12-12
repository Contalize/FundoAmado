import type { Metadata } from "next";
import { PageHead } from "@/components/PageHead";
import Link from "next/link";
import { ChevronDown, ShoppingCart, Wallet } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { ausenteNoBanco, unwrap } from "@/lib/consulta";
import {
  agruparPorSecao,
  dividirLista,
  categoriaDoMercado,
  itensAcabando,
  itensFrequentes,
  situacaoDoMercado,
  subtotalItens,
  tipoDePreco,
  totalDaLinha,
  totalSeTodosComPreco,
  ordemDasSecoes,
  ultimaCompra,
  ultimoPreco,
  type ItemDeHistorico,
} from "@/lib/compras";
import { categoriaServeTipo } from "@/lib/lancamentos";
import { periodoAtual, rangeDoMes } from "@/lib/periodo";
import { subtituloDoProduto } from "@/lib/produtos";
import { ehUuid } from "@/lib/form";
import { fmtBRL, MONTH_NAMES } from "@/lib/format";
import { ActionButton } from "@/components/ActionButton";
import { AdicionarItem } from "@/components/compras/AdicionarItem";
import { ListaAtualAVista, NovaLista } from "@/components/compras/NovaLista";
import { ComecarCompra, TelaDaCompra } from "@/components/compras/ModoMercado";
import { FolhaDePreco } from "@/components/compras/FolhaDePreco";
import { BotaoDividir, DividirConta } from "@/components/compras/DividirConta";
import { ComparadorEmbalagens } from "@/components/compras/ComparadorEmbalagens";
import { AtualizarSozinha } from "@/components/compras/AtualizarSozinha";
import { OpcoesDaLista } from "@/components/compras/OpcoesDaLista";
import { resumoDaLista, type Participante } from "@/lib/listas";
import { FinalizarCompraModal } from "@/components/compras/FinalizarCompraModal";
import { ItemDaLista } from "@/components/compras/ItemDaLista";
import { PainelDespensa, type ItemDespensa } from "@/components/compras/PainelDespensa";
import { TelaAcesa } from "@/components/compras/TelaAcesa";
import type { Categoria, HouseholdMember, ItemCompra, ListaCompras } from "@/lib/supabase/types";
import { limparComprados, repetirUltimaCompra } from "./actions";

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
            <span className={s.estourou ? "acima" : undefined}>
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
          <div className="budget-fill casal" style={{ width: `${s.pct}%`, background: s.estourou ? "var(--despesa-serie)" : undefined }} />
          {estimado > 0 && (
            <div className="budget-fill estimado" style={{ width: `${Math.max(0, s.pctComLista - s.pct)}%` }} />
          )}
        </div>
      )}
      {orcado > 0 && estimado > 0 && (
        <p className={`list-meta${s.estouraComLista ? " acima" : ""}`}>
          {s.estouraComLista
            ? `Esta lista (≈ ${fmtBRL(estimado)}) passa ${fmtBRL(-s.aposALista)} do orçamento.`
            : `Esta lista (≈ ${fmtBRL(estimado)}) ainda deixa ${fmtBRL(s.aposALista)}.`}
        </p>
      )}
    </div>
  );
}

export const metadata: Metadata = { title: "Mercado" };

// Etiqueta de quem vê uma lista que não é da família inteira (null = família: sem etiqueta). O criador vê sempre, mesmo
// fora de `compartilhada_com`; quem recebe a lista vê o nome de quem a criou.
function quemVe(l: ListaCompras, members: HouseholdMember[], meuMembroId: string): string | null {
  if (l.compartilhada_com === null) return null;
  const outros = members
    .filter((m) => m.id !== meuMembroId && (m.user_id === l.created_by || l.compartilhada_com?.includes(m.id)))
    .map((m) => m.profiles?.display_name ?? "Alguém");
  return outros.length ? `Você e ${outros.join(", ")}` : "Só você";
}

export default async function ComprasPage({ searchParams }: { searchParams: Promise<{ lista?: string }> }) {
  const ctx = await exigirHousehold();
  const sp = await searchParams;
  const supabase = await createClient();

  // Duas idas ao banco: as listas (com as categorias, que não dependem delas) e, depois, o lote da lista aberta.
  const [resListas, resCategorias] = await Promise.all([
    supabase
      .from("listas_compras")
      .select("*")
      .eq("household_id", ctx.householdId)
      .order("created_at")
      .returns<ListaCompras[]>(),
    supabase
      .from("categorias")
      .select("id, nome, nivel1")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<Pick<Categoria, "id" | "nome" | "nivel1">[]>(),
  ]);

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
  const membros = ctx.members.map((m) => ({ id: m.id, nome: m.profiles?.display_name ?? "Alguém" }));
  const outros = ctx.members
    .filter((m) => m.id !== ctx.memberId)
    .map((m) => ({ id: m.id, nome: m.profiles?.display_name ?? "Alguém" }));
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
            {outros.length > 0
              ? "Você escolhe quem vê cada lista, e ela se atualiza para quem vê."
              : "Só você está nesta família por enquanto. Quando a outra pessoa entrar (menu Conta, Família e convites), ela passa a ver as listas."}
          </p>
          <NovaLista primeira outros={outros} membros={membros} />
        </div>
      </>
    );
  }

  const hoje = periodoAtual();
  // Preço e nome do histórico só das listas da família inteira (as restritas da 0030 ficam de fora).
  const listasFamilia = listas.filter((l) => l.compartilhada_com === null).map((l) => l.id);
  const categoriasDespesa = (resCategorias.data ?? []).filter((c) => categoriaServeTipo(c.nivel1, "Despesa"));
  // Orçamento e gasto do mês na categoria do mercado (o que a família vê: o RLS já tira o individual do outro).
  // É um card auxiliar: se qualquer leitura dele falhar, ele some (nunca um número errado) e a lista segue.
  const categoriaMercado = resCategorias.error ? undefined : categoriaDoMercado(categoriasDespesa);
  const { inicio, fimExclusivo } = rangeDoMes(hoje.mes, hoje.ano);
  const nada = { data: null, error: null };
  const [resItens, resHistorico, resArquivados, resDespensa, resOrcamento, resGasto, resPessoas] = await Promise.all([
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
      .select("nome, secao, comprado_em, preco, quantidade")
      .eq("household_id", ctx.householdId)
      .in("lista_id", listasFamilia)
      .order("created_at", { ascending: false })
      .limit(400)
      .returns<(ItemDeHistorico & { comprado_em: string | null; preco: number | null; quantidade: string | null })[]>(),
    // Só para "Repetir a última compra" (a lista tem que estar vazia para o botão aparecer).
    supabase
      .from("itens_compra")
      .select("id, arquivado_em, secao, comprado_em")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", atual.id)
      .not("arquivado_em", "is", null)
      .order("arquivado_em", { ascending: false })
      .limit(200)
      .returns<{ id: string; arquivado_em: string | null; secao: ItemCompra["secao"]; comprado_em: string | null }[]>(),
    supabase
      .from("pantry_items")
      .select("id, name, barcode_ean, quantity, min_quantity, unit")
      .eq("household_id", ctx.householdId)
      .order("name")
      .returns<ItemDespensa[]>(),
    categoriaMercado
      ? supabase
          .from("orcamentos")
          .select("valor")
          .eq("household_id", ctx.householdId)
          .eq("categoria_id", categoriaMercado)
          .maybeSingle<{ valor: number }>()
      : nada,
    categoriaMercado
      ? supabase
          .from("lancamentos")
          .select("valor")
          .eq("household_id", ctx.householdId)
          .eq("tipo", "Despesa")
          .eq("categoria_id", categoriaMercado)
          .gte("data", inicio)
          .lt("data", fimExclusivo)
          .returns<{ valor: number }[]>()
      : nada,
    supabase
      .from("lista_participantes")
      .select("membro_id, nome, partes")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", atual.id)
      .order("created_at")
      .returns<Participante[]>(),
  ]);
  // Antes da 0039 a tabela não existe: a lista fica sem participantes.
  const participantes = ausenteNoBanco(resPessoas.error) ? [] : unwrap(resPessoas);
  const resumo = resumoDaLista(atual, participantes.length);
  const criei = atual.created_by === ctx.userId;
  const itens = unwrap(resItens);
  // Marca (ou nome do produto) do código bipado, por baixo do nome do item. Só enfeite: se a leitura falha, a linha fica como era.
  const eansDaLista = [...new Set(itens.flatMap((i) => (i.ean ? [i.ean] : [])))];
  const { data: codigos } = eansDaLista.length
    ? await supabase
        .from("products_catalog")
        .select("barcode_ean, name, brand")
        .eq("household_id", ctx.householdId)
        .in("barcode_ean", eansDaLista)
        .returns<{ barcode_ean: string; name: string; brand: string | null }[]>()
    : { data: [] };
  const produtoDoCodigo = new Map((codigos ?? []).map((c) => [c.barcode_ean, c]));
  const subtituloDe = (i: { nome: string; ean?: string | null }) =>
    subtituloDoProduto(i.nome, i.ean ? produtoDoCodigo.get(i.ean) : undefined);
  const { pendentes, noCarrinho, adiados } = dividirLista(itens);
  const ativos = [...pendentes, ...noCarrinho]; // o que conta no progresso e no total desta ida ao mercado
  const historico = unwrap(resHistorico);
  const naLista = itens.map((i) => i.nome);
  const acabando = itensAcabando(historico, naLista, new Date());
  // O que já aparece em "Pode estar acabando" não se repete nos frequentes.
  const frequentes = itensFrequentes(historico, [...naLista, ...acabando.map((a) => a.nome)]);
  // Com item no carrinho e item a comprar, a compra está acontecendo: a lista vem antes das sugestões e a tela
  // não apaga.
  const comprando = noCarrinho.length > 0 && pendentes.length > 0;
  const ultima = ultimaCompra(unwrap(resArquivados));

  const ordem = ordemDasSecoes(ultima);
  const paraDividir = (i: ItemCompra) => ({
    id: i.id,
    nome: i.nome,
    total: i.preco != null ? totalDaLinha(i.preco, i.quantidade) : 0,
  });

  const mercado: Mercado | null =
    categoriaMercado && !resOrcamento.error && !resGasto.error
      ? {
          orcado: resOrcamento.data?.valor ?? 0,
          gasto: Math.round((resGasto.data ?? []).reduce((soma, l) => soma + l.valor, 0) * 100) / 100,
        }
      : null;
  // Subtotal considera quantidade * preço unitário de cada item.
  const comPreco = ativos.filter((i) => i.preco != null).length;
  const totalEstimado = subtotalItens(ativos);
  const totalCarrinho = subtotalItens(noCarrinho);
  const pctCarrinho = ativos.length > 0 ? Math.round((noCarrinho.length / ativos.length) * 100) : 0;

  return (
    <TelaDaCompra
      key={atual.id}
      listaId={atual.id}
      nomeLista={atual.nome}
      noCarrinho={noCarrinho.length}
      ativos={ativos.length}
      totalCarrinho={totalCarrinho}
      previsto={totalEstimado}
      semPreco={ativos.length - comPreco}
      orcamento={Number(atual.orcamento ?? 0)}
    >
      <div className="fora-da-compra">
        <PageHead titulo="Mercado" />
      </div>
      <AtualizarSozinha householdId={ctx.householdId} />
      <TelaAcesa ativa={comprando} />

      <div className="fora-da-compra">
        {/* Listas no topo, sempre: trocar de lista e criar outra (churrasco, farmácia) a um toque. */}
        <div className="compra-listas-barra">
          <nav className="compra-listas" aria-label="Listas de compras">
            {listas.map((l) => (
              <Link
                key={l.id}
                href={`/compras?lista=${l.id}`}
                className="chip"
                aria-current={l.id === atual.id ? "true" : undefined}
              >
                {l.nome}
                {quemVe(l, ctx.members, ctx.memberId) && (
                  <span style={{ fontWeight: 400, fontSize: 12 }}> · {quemVe(l, ctx.members, ctx.memberId)}</span>
                )}
              </Link>
            ))}
          </nav>
          <NovaLista outros={outros} membros={membros} />
          <ListaAtualAVista listaId={atual.id} />
        </div>
        <div className="compra-lista-cabecalho">
          <p>
            <strong>{atual.nome}</strong>
            {resumo && <span> · {resumo}</span>}
          </p>
          <OpcoesDaLista
            listaId={atual.id}
            nome={atual.nome}
            membros={membros}
            configura={criei}
            podeExcluir={atual.compartilhada_com === null || criei}
            inicial={{
              tipo: atual.tipo ?? "rotina",
              data_evento: atual.data_evento ?? null,
              orcamento: atual.orcamento ?? null,
              participantes,
            }}
          />
        </div>
      </div>

      <AdicionarItem
        key={atual.id}
        listaId={atual.id}
        acabando={acabando}
        frequentes={frequentes}
        recolherSugestoes={comprando}
        itensDaLista={itens.map((i) => ({ nome: i.nome, ean: i.ean ?? null, comprado: !!i.comprado_em }))}
      />

      <div className="fora-da-compra">
        {/* Começar a compra: a tela vira modo foco. Comparar embalagens fica na barra da compra e na ficha do item. */}
        <div className="compra-atalhos-topo">
          {ativos.length > 0 && <ComecarCompra listaId={atual.id} />}
        </div>

        {ativos.length > 0 && (
          <div className="card compra-progresso">
            <div className="compra-progresso-topo">
              <span>
                No carrinho: <strong>{noCarrinho.length}</strong> de {ativos.length} ({pctCarrinho}%)
              </span>
              <span className="subtotal">Subtotal: {fmtBRL(totalCarrinho)}</span>
            </div>
            <div
              className="budget-bar compra-orcamento"
              role="progressbar"
              aria-valuenow={pctCarrinho}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Progresso dos itens no carrinho"
            >
              <div className="budget-fill casal" style={{ width: `${pctCarrinho}%`, transition: "width 0.2s ease" }} />
            </div>
            {comPreco > 0 && (
              <p className="list-meta">
                Total estimado da lista: <strong>{fmtBRL(totalEstimado)}</strong>
                {comPreco < ativos.length && ` (${comPreco} de ${ativos.length} ${ativos.length === 1 ? "item" : "itens"} com preço)`}
              </p>
            )}
            {!!atual.orcamento && (
              <p className="list-meta">
                Orçamento da lista: <strong>{fmtBRL(Number(atual.orcamento))}</strong>
                {totalEstimado > Number(atual.orcamento)
                  ? ` · o previsto passa ${fmtBRL(totalEstimado - Number(atual.orcamento))}`
                  : ` · restam ${fmtBRL(Number(atual.orcamento) - totalEstimado)} depois desta lista`}
              </p>
            )}
            {(totalCarrinho > 0 || totalEstimado > 0) && (
              <div className="row-actions compra-progresso-acoes">
                <BotaoDividir />
              </div>
            )}
          </div>
        )}

        {mercado && atual.tipo !== "evento" && <LinhaDoMercado mercado={mercado} estimado={totalEstimado} mes={hoje.mes} />}
      </div>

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
        {agruparPorSecao(pendentes, ordem).map((grupo) => (
          <section key={grupo.secao} className="card compra-grupo">
            <h2 className="compra-secao">
              {grupo.secao} <span>{grupo.itens.length}</span>
            </h2>
            <ul className="compra-lista">
              {grupo.itens.map((i) => (
                <ItemDaLista
                  key={i.id}
                  item={i}
                  subtitulo={subtituloDe(i)}
                  precoReferencia={ultimoPreco(
                    historico.filter((h) => h.comprado_em !== i.comprado_em),
                    i.nome,
                    tipoDePreco(i.quantidade),
                  )}
                />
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
                <ItemDaLista
                  key={i.id}
                  item={i}
                  subtitulo={subtituloDe(i)}
                  precoReferencia={ultimoPreco(
                    historico.filter((h) => h.comprado_em !== i.comprado_em),
                    i.nome,
                    tipoDePreco(i.quantidade),
                  )}
                />
              ))}
            </ul>
          </details>
          <div className="row-actions">
            <FinalizarCompraModal
              key={atual.id}
              listaId={atual.id}
              nomeLista={atual.nome}
              listaDaFamilia={atual.compartilhada_com === null}
              totalCarrinho={totalSeTodosComPreco(noCarrinho)}
              semPreco={noCarrinho.filter((i) => i.preco == null).length}
              noCarrinho={noCarrinho.map(paraDividir)}
              sobras={[...pendentes, ...adiados].map((i) => i.id)}
              temDivisao={participantes.length > 1}
              categorias={categoriasDespesa}
              members={ctx.members}
              meuMembroId={ctx.memberId}
              categoriaSugeridaId={categoriaMercado}
            />
            <ActionButton
              label="Só limpar"
              confirmMsg="Arquivar todos os itens marcados no carrinho sem gerar lançamento?"
              action={limparComprados.bind(null, atual.id)}
            />
          </div>
        </section>
      )}

      {adiados.length > 0 && (
        <section className="card compra-grupo">
          <h2 className="compra-secao">
            Não tinha e depois <span>{adiados.length}</span>
          </h2>
          <ul className="compra-lista">
            {adiados.map((i) => (
              <ItemDaLista key={i.id} item={i} subtitulo={subtituloDe(i)} />
            ))}
          </ul>
        </section>
      )}

      <div className="fora-da-compra">
        <PainelDespensa listaId={atual.id} itens={resDespensa.data ?? []} />
      </div>

      <ComparadorEmbalagens key={`comparar-${atual.id}`} itens={ativos.map((i) => ({ id: i.id, nome: i.nome }))} />

      <DividirConta
        key={`dividir-${atual.id}`}
        listaId={atual.id}
        nomeLista={atual.nome}
        valorSugerido={totalCarrinho > 0 ? totalCarrinho : totalEstimado}
        semPreco={(noCarrinho.length > 0 ? noCarrinho : ativos).filter((i) => i.preco == null).length}
        itens={(noCarrinho.length > 0 ? noCarrinho : ativos).map(paraDividir)}
        listaToda={
          noCarrinho.length > 0 && pendentes.length > 0 ? { valor: totalEstimado, itens: ativos.map(paraDividir) } : undefined
        }
        familia={membros}
        participantes={participantes}
        meuMembroId={ctx.memberId}
      />

      <FolhaDePreco />
    </TelaDaCompra>
  );
}
