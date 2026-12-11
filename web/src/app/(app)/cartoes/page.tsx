import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Pencil } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { carregarCartoes, carregarContas, todasAsLinhas } from "@/lib/consulta";
import { contaServeResp } from "@/lib/contas";
import { faturasAPagar, fechamentoDaFatura, limiteDisponivel, situacaoDaFatura } from "@/lib/cartoes";
import { hojeSP } from "@/lib/periodo";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { AbasExtrato } from "@/components/AbasExtrato";
import { Monograma } from "@/components/Monograma";
import { PageHead } from "@/components/PageHead";
import type { Cartao, Lancamento } from "@/lib/supabase/types";
import { arquivarCartao, criarCartao, editarCartao, excluirCartao, pagarFatura } from "../conta/cartoes-actions";

export const metadata: Metadata = { title: "Cartões e faturas" };

type Compra = Pick<
  Lancamento,
  "id" | "descricao" | "valor" | "data" | "parcela_num" | "parcela_total" | "resp_type"
> & { data_pagamento: string; cartao_id: string };

// Campos de criar e editar: os mesmos nomes que lerCartao (cartoes-actions) lê.
function CamposDoCartao({ c, prefixo }: { c?: Cartao; prefixo: string }) {
  return (
    <>
      <div className="form-group">
        <label className="form-label" htmlFor={`${prefixo}-nome`}>
          Nome
        </label>
        <input id={`${prefixo}-nome`} name="nome" defaultValue={c?.nome} required maxLength={60} className="form-control" placeholder="Ex.: Nubank, Itaú Visa" />
      </div>
      <div style={{ display: "flex", gap: 10 }}>
        <div className="form-group" style={{ flex: 1 }}>
          <label className="form-label" htmlFor={`${prefixo}-fech`}>
            Fecha no dia
          </label>
          <input id={`${prefixo}-fech`} name="fechamento" type="number" inputMode="numeric" min={1} max={31} required defaultValue={c?.dia_fechamento} className="form-control" />
        </div>
        <div className="form-group" style={{ flex: 1 }}>
          <label className="form-label" htmlFor={`${prefixo}-venc`}>
            Vence no dia
          </label>
          <input id={`${prefixo}-venc`} name="vencimento" type="number" inputMode="numeric" min={1} max={31} required defaultValue={c?.dia_vencimento} className="form-control" />
        </div>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor={`${prefixo}-limite`}>
          Limite (R$) <span>(opcional)</span>
        </label>
        <input
          id={`${prefixo}-limite`}
          name="limite"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          defaultValue={c?.limite != null ? c.limite.toFixed(2).replace(".", ",") : ""}
          className="form-control"
        />
        <p className="form-hint">Com ele, a tela mostra quanto do limite as compras em aberto já usam.</p>
      </div>
    </>
  );
}

export default async function CartoesPage({ searchParams }: { searchParams: Promise<{ cartao?: string }> }) {
  const ctx = await exigirHousehold();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ disponivel, cartoes }, { contas }] = await Promise.all([
    carregarCartoes(supabase, ctx.householdId),
    carregarContas(supabase, ctx.householdId),
  ]);
  // Em páginas: o banco corta em 1000 linhas sem avisar, e a fatura e o limite sairiam menores que a dívida real. Sem a
  // 0028 (cartao_id não existe) nem se consulta. O `id` no fim da ordem mantém as páginas estáveis.
  const compras = disponivel
    ? await todasAsLinhas<Compra>((de, ate) =>
        supabase
          .from("lancamentos")
          .select("id, descricao, valor, data, data_pagamento, parcela_num, parcela_total, resp_type, cartao_id")
          .eq("household_id", ctx.householdId)
          .not("cartao_id", "is", null)
          .eq("status_pagamento", "A Pagar")
          .order("data_pagamento")
          .order("data")
          .order("id")
          .range(de, ate)
          .returns<Compra[]>(),
      )
    : [];

  const hoje = hojeSP();
  const aPagar = compras.map((c) => ({ ...c, valor: Number(c.valor) }));
  // Arquivado com fatura a pagar continua na lista: arquivar tira dos formulários, não esconde a dívida.
  const ativos = cartoes.filter((c) => !c.arquivado || aPagar.some((p) => p.cartao_id === c.id));
  const arquivados = cartoes.filter((c) => !ativos.includes(c));
  const contasAtivas = contas.filter((c) => !c.arquivada);
  // Um cartão escolhido no topo (?cartao=): só ele aparece. Id que não é de um cartão da lista é ignorado.
  const escolhido = ativos.some((c) => c.id === sp.cartao) ? (sp.cartao ?? "") : "";
  const visiveis = escolhido ? ativos.filter((c) => c.id === escolhido) : ativos;
  const proximaFatura = (c: Cartao) => faturasAPagar(aPagar.filter((p) => p.cartao_id === c.id))[0];
  const escopo = (c: Cartao) => (c.resp_type === "casal" ? ctx.householdName : "Só meu");

  return (
    <>
      <PageHead titulo="Cartões e faturas" />
      <AbasExtrato atual="cartoes" mes={Number(hoje.slice(5, 7))} ano={Number(hoje.slice(0, 4))} comDivisao={ctx.members.length > 1} />

      {!disponivel ? (
        <div className="card">
          <p className="list-meta">
            Cartões ainda não estão ativos neste banco: falta aplicar a migration 0028 (veja o README).
          </p>
        </div>
      ) : (
        <>
          {ativos.length > 1 && (
            <nav className="chips" aria-label="Escolher cartão" style={{ marginBottom: 12 }}>
              <Link href="/cartoes" className="chip" aria-current={escolhido === "" ? "page" : undefined}>
                Todos
              </Link>
              {ativos.map((c) => {
                const f = proximaFatura(c);
                return (
                  <Link key={c.id} href={`/cartoes?cartao=${c.id}`} className="chip" aria-current={escolhido === c.id ? "page" : undefined}>
                    <Monograma nome={c.nome} />
                    {c.nome}
                    {f && <span style={{ fontWeight: 500 }}>{fmtBRL(f.total)}</span>}
                  </Link>
                );
              })}
            </nav>
          )}
          {visiveis.map((c) => {
            const minhas = aPagar.filter((p) => p.cartao_id === c.id);
            const faturas = faturasAPagar(minhas);
            const emAberto = faturas.reduce((s, f) => s + Math.round(f.total * 100), 0) / 100;
            const livre = limiteDisponivel(c.limite, emAberto);
            const depois = faturas.slice(3);
            return (
              <div className="card" key={c.id}>
                <div className="list-row">
                  <div className="list-main">
                    <div className="list-title">
                      <Monograma nome={c.nome} />
                      {c.nome}
                    </div>
                    <div className="list-meta">
                      Fecha dia {c.dia_fechamento} · vence dia {c.dia_vencimento} · {escopo(c)}
                      {c.arquivado ? " · arquivado" : ""}
                    </div>
                  </div>
                  {faturas[0] && (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", textAlign: "right" }}>
                      <span className="list-meta">Próxima fatura</span>
                      <span className="list-amount">{fmtBRL(faturas[0].total)}</span>
                      <span className="list-meta">vence {fmtDataBR(faturas[0].vencimento).slice(0, 5)}</span>
                    </div>
                  )}
                </div>
                {livre !== null && c.limite !== null && (
                  <p className="list-meta" style={{ marginTop: 6 }}>
                    Limite {fmtBRL(c.limite)} ·{" "}
                    <strong style={livre < 0 ? { color: "var(--red)" } : undefined}>
                      {livre < 0 ? `passou ${fmtBRL(-livre)}` : `disponível ${fmtBRL(livre)}`}
                    </strong>{" "}
                    (as parcelas futuras também ocupam o limite)
                  </p>
                )}

                {faturas.length === 0 && <p className="list-meta" style={{ marginTop: 8 }}>Nenhuma fatura a pagar.</p>}
                {faturas.slice(0, 3).map((f, i) => {
                  const fechamento = fechamentoDaFatura(f.vencimento, c.dia_fechamento, c.dia_vencimento);
                  const situacao = situacaoDaFatura(f.vencimento, fechamento, hoje);
                  // Só as contas que podem pagar todas as compras da fatura (conta da família não paga gasto pessoal).
                  const pagadoras = contasAtivas.filter((ct) => f.itens.every((it) => contaServeResp(ct, it.resp_type)));
                  return (
                    <div key={f.vencimento} style={{ borderTop: "1px solid var(--card-bd)", marginTop: 12, paddingTop: 10 }}>
                      <div className="list-row">
                        <div className="list-main">
                          <div className="list-title">Fatura que vence {fmtDataBR(f.vencimento)}</div>
                          <div className="list-meta">
                            {situacao === "aberta" ? (
                              <>
                                Acumulado até hoje · fecha em <strong>{fmtDataBR(fechamento)}</strong>, e depois disso não entra mais compra
                              </>
                            ) : situacao === "fechada"
                                ? "Fechada: o valor não muda mais"
                                : "Atrasada: o vencimento já passou"}
                          </div>
                        </div>
                        <span className={`list-amount${situacao === "atrasada" ? " atrasada" : ""}`}>{fmtBRL(f.total)}</span>
                      </div>
                      <details className="ver-mais">
                        <summary>Compras ({f.itens.length})</summary>
                        {f.itens.map((it) => (
                          <div className="list-row" key={it.id}>
                            <div className="list-main">
                              <div className="list-title" style={{ fontWeight: 500 }}>{it.descricao}</div>
                              <div className="list-meta">
                                {fmtDataBR(it.data)}
                                {it.parcela_total && it.parcela_total > 1 ? ` · parcela ${it.parcela_num}/${it.parcela_total}` : ""}
                              </div>
                            </div>
                            <span className="list-amount">{fmtBRL(it.valor)}</span>
                            <Link
                              href={`/lancamentos/${it.id}/editar?voltar=${encodeURIComponent("/cartoes")}`}
                              className="row-action-btn"
                              aria-label={`Editar ${it.descricao}`}
                              title="Editar"
                            >
                              <Pencil size={16} aria-hidden />
                            </Link>
                          </div>
                        ))}

                      </details>
                      {/* Só a primeira a vencer: pagar é abrir, escolher a conta e confirmar (dois passos de propósito). */}
                      {i === 0 && (
                        <details className="ver-mais">
                          <summary>Pagar esta fatura</summary>
                          <ActionForm action={pagarFatura.bind(null, c.id, f.vencimento)} okMsg="Fatura paga.">
                            <div className="form-group">
                              <label className="form-label" htmlFor={`pagar-${c.id}`}>
                                De qual conta sai?
                              </label>
                              <select id={`pagar-${c.id}`} name="contaId" className="form-control" defaultValue={pagadoras[0]?.id ?? ""}>
                                {pagadoras.map((ct) => (
                                  <option key={ct.id} value={ct.id}>
                                    {ct.nome} ({fmtBRL(ct.saldo)})
                                  </option>
                                ))}
                                <option value="">Nenhuma: só marcar como paga</option>
                              </select>
                            </div>
                            <button type="submit" className="btn-submit">
                              Confirmar pagamento de {fmtBRL(f.total)}
                            </button>
                          </ActionForm>
                        </details>
                      )}
                    </div>
                  );
                })}
                {depois.length > 0 && (
                  <p className="list-meta" style={{ marginTop: 10 }}>
                    E mais {depois.length} {depois.length === 1 ? "fatura" : "faturas"} com parcelas, até {fmtDataBR(depois[depois.length - 1].vencimento)}:{" "}
                    {fmtBRL(depois.reduce((s, f) => s + Math.round(f.total * 100), 0) / 100)}.
                  </p>
                )}

                <Link href={`/lancamentos?cartao=${c.id}`} className="card-link">
                  Compras deste cartão no Extrato, mês a mês <ArrowRight size={16} aria-hidden />
                </Link>

                <details style={{ marginTop: 10 }}>
                  <summary style={{ fontSize: 13, cursor: "pointer" }}>Editar cartão</summary>
                  <ActionForm action={editarCartao.bind(null, c.id)} style={{ marginTop: 12 }} okMsg="Cartão salvo.">
                    <CamposDoCartao c={c} prefixo={`ed-${c.id}`} />
                    <p className="form-hint">Mudar os dias vale para as próximas compras; as já lançadas ficam na fatura em que caíram.</p>
                    <button type="submit" className="btn-submit">
                      Salvar
                    </button>
                  </ActionForm>
                  <div className="lote">
                    {c.arquivado ? (
                      <ActionButton label="Reativar" okMsg="Cartão reativado." action={arquivarCartao.bind(null, c.id, false)} />
                    ) : (
                      <ActionButton label="Arquivar" okMsg="Cartão arquivado." action={arquivarCartao.bind(null, c.id, true)} />
                    )}
                    <ActionButton
                      label="Excluir"
                      className="row-action-btn excluir"
                      confirmMsg={`Excluir “${c.nome}”?`}
                      action={excluirCartao.bind(null, c.id)}
                    />
                  </div>
                </details>
              </div>
            );
          })}

          <details className="card" open={ativos.length === 0}>
            <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Novo cartão</summary>
            <ActionForm action={criarCartao} resetOnSuccess style={{ marginTop: 14 }}>
              <CamposDoCartao prefixo="novo" />
              {ctx.members.length > 1 && (
                <div className="form-group">
                  <label className="form-label" htmlFor="cartao-escopo">
                    De quem é
                  </label>
                  <select id="cartao-escopo" name="escopo" className="form-control" defaultValue="member">
                    <option value="member">Só meu</option>
                    <option value="casal">{ctx.householdName}</option>
                  </select>
                  <p className="form-hint">
                    Cartão da família os dois veem e só recebe gastos da família; o seu, só você vê. Depois de criado, isto não muda.
                  </p>
                </div>
              )}
              <p className="form-hint">
                O fechamento e o vencimento estão na fatura ou no app do banco. A compra feita no dia do fechamento já vai para a fatura seguinte.
              </p>
              <button type="submit" className="btn-submit">
                Criar cartão
              </button>
            </ActionForm>
          </details>

          {arquivados.length > 0 && (
            <details className="card">
              <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Arquivados ({arquivados.length})</summary>
              {arquivados.map((c) => (
                <div className="list-row" key={c.id}>
                  <div className="list-main">
                    <div className="list-title">
                      <Monograma nome={c.nome} />
                      {c.nome}
                    </div>
                    <div className="list-meta">{escopo(c)}</div>
                  </div>
                  <ActionButton label="Reativar" okMsg="Cartão reativado." action={arquivarCartao.bind(null, c.id, false)} />
                </div>
              ))}
            </details>
          )}
        </>
      )}
    </>
  );
}
