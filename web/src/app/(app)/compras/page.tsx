import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { ausenteNoBanco, unwrap } from "@/lib/consulta";
import { agruparPorSecao, itensFrequentes, somarPrecos, type ItemDeHistorico } from "@/lib/compras";
import { ehUuid } from "@/lib/form";
import { fmtBRL } from "@/lib/format";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { AbasProjetos } from "@/components/projetos/AbasProjetos";
import { AdicionarItem } from "@/components/compras/AdicionarItem";
import { ItemDaLista } from "@/components/compras/ItemDaLista";
import type { ItemCompra, ListaCompras } from "@/lib/supabase/types";
import { criarLista, excluirLista, fecharCompra, limparComprados } from "./actions";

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
        <AbasProjetos atual="compras" />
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
        <AbasProjetos atual="compras" />
        <div className="card">
          <div className="card-title">
            <ShoppingCart size={18} aria-hidden /> Crie a primeira lista
          </div>
          <p style={{ fontSize: 14, color: "var(--ink-3)" }}>
            Os dois veem a mesma lista e ela atualiza para ambos.
          </p>
          <NovaLista padrao="Mercado" />
        </div>
      </>
    );
  }

  const [resItens, resHistorico] = await Promise.all([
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
      .select("nome, secao")
      .eq("household_id", ctx.householdId)
      .order("created_at", { ascending: false })
      .limit(400)
      .returns<ItemDeHistorico[]>(),
  ]);
  const itens = unwrap(resItens);
  const pendentes = itens.filter((i) => !i.comprado_em);
  const noCarrinho = itens.filter((i) => i.comprado_em);
  const frequentes = itensFrequentes(unwrap(resHistorico), itens.map((i) => i.nome));
  // Preço (0013) é opcional: o total soma só quem tem preço e diz quantos itens entraram na conta.
  const comPreco = itens.filter((i) => i.preco != null).length;
  const totalCarrinho = somarPrecos(noCarrinho);

  return (
    <>
      <AbasProjetos atual="compras" />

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

      <AdicionarItem key={atual.id} listaId={atual.id} frequentes={frequentes} />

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

      {itens.length === 0 && (
        <div className="empty">
          <div className="empty-icon">
            <ShoppingCart size={54} aria-hidden />
          </div>
          <p>A lista está vazia. Adicione o primeiro item acima.</p>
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
          <h2 className="compra-secao">
            No carrinho <span>{noCarrinho.length}</span>
            {totalCarrinho > 0 && <span className="compra-total">{fmtBRL(totalCarrinho)}</span>}
          </h2>
          <ul className="compra-lista">
            {noCarrinho.map((i) => (
              <ItemDaLista key={i.id} item={i} />
            ))}
          </ul>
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
