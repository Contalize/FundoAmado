"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Scale, ShoppingCart, X } from "lucide-react";
import { adicionarItemNatural, biparNoCarrinho } from "@/app/(app)/compras/actions";
import { chamarAction } from "@/lib/chamar-action";
import { avisar } from "@/lib/avisos";
import { SEM_CONEXAO } from "@/lib/chamar-action";
import { quantidadeDoBipe } from "@/lib/compras";
import {
  BASE_DO_EIXO,
  compararComUltima,
  custoNormalizado,
  EVENTO_COMPARAR,
  fmtCusto,
  fmtPct,
  lerNumero,
  lerPacote,
  UNIDADES,
  type DetalheComparar,
  type Embalagem,
  type UnidadeEmbalagem,
} from "@/lib/embalagem";
import { fmtBRL } from "@/lib/format";
import {
  abreONome,
  sugerirItemDaLista,
  textoDaUltimaDoItem,
  textoDoHistorico,
  textoDoTamanho,
  type CompraParecida,
  type ItemParaSugerir,
  type PrecoPago,
  type Produto,
  type Tamanho,
  type UltimaDoItem,
} from "@/lib/produtos";
import { buscarComprasParecidas, buscarUltimaDoItem } from "@/app/(app)/compras/produto-actions";

const comoEmbalagem = (preco: number, t: Tamanho): Embalagem => ({
  preco,
  tamanho: t.tamanho,
  unidade: t.unidade,
  pacote: t.pacote,
});

export interface Bipado {
  ean: string;
  produto: Produto | null;
  historico: PrecoPago[];
}

// Depois do bipe: confirma o nome (na 1ª vez, dá o nome) e o preço pago. "No carrinho" é o uso no mercado: o preço vai
// para o item e para o histórico do produto. "Só na lista" é o bipe em casa, da embalagem que acabou.
export function ProdutoBipado({
  listaId,
  bipado,
  itensDaLista,
  onFechar,
  onProximo,
}: {
  listaId: string;
  bipado: Bipado;
  itensDaLista: ItemParaSugerir[];
  onFechar: () => void;
  onProximo: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { ean, produto, historico } = bipado;
  // Aqui o preço é o da embalagem: um preço por kg do histórico não serve de "mesmo preço".
  const ultimo = produto?.ultimoPreco ?? historico.find((h) => !h.tipo)?.preco ?? null;
  const textoHistorico = textoDoHistorico(historico);
  // Preço começa vazio: o último vem como dica e botão, para não gravar preço velho sem querer.
  const [preco, setPreco] = useState("");
  const [qtd, setQtd] = useState("1");
  const precoNum = lerNumero(preco);
  // Tamanho da UNIDADE (400 g). Já conhecido (catálogo ou última compra): vem preenchido e recolhido; senão, aberto e opcional.
  const sugerido = produto?.embalagem ?? historico.find((h) => h.embalagem)?.embalagem ?? null;
  const [tam, setTam] = useState(sugerido ? String(sugerido.tamanho).replace(".", ",") : "");
  const [un, setUn] = useState<UnidadeEmbalagem>(sugerido?.unidade ?? "g");
  const [editandoTam, setEditandoTam] = useState(!sugerido);
  const tamNum = lerNumero(tam);
  // Unidades no pacote (12 rolos): só em multipacote. Não é a quantidade comprada (os chips acima).
  const [pct, setPct] = useState(sugerido && sugerido.pacote > 1 ? String(sugerido.pacote) : "");
  const pacoteNum = lerPacote(pct);
  // O nome é o do ITEM da lista ("Leite"); o do produto bipado ("Leite Integral Shefa 1 L") vai à parte, para o catálogo.
  // Sugestão só quando é inequívoca (mesmo código, ou um único item que abre o nome do produto): sempre dita na tela.
  const sugestao = produto ? sugerirItemDaLista(itensDaLista, ean, produto.nome) : null;
  const [nome, setNome] = useState(sugestao?.nome ?? "");
  const nomeDoProduto = produto?.nome ?? nome;
  // Com a sugestão aceita na tela, os chips ficam de fora (o preço não desce); ao mexer no nome eles voltam.
  const sugestaoAceita = sugestao !== null && nome === sugestao.nome;
  // Mesmo item, qualquer marca: a última compra do item pelo nome (só leitura). O resultado vale para o nome pedido; se
  // o nome muda, a linha some até a nova resposta chegar.
  const [doItem, setDoItem] = useState<{ nome: string; ultima: UltimaDoItem | null } | null>(null);
  const nomeDoItem = nome.trim();
  useEffect(() => {
    if (nomeDoItem.length < 2) return;
    let atual = true;
    const t = setTimeout(async () => {
      try {
        const r = await buscarUltimaDoItem(nomeDoItem);
        if (atual && "ultima" in r) setDoItem({ nome: nomeDoItem, ultima: r.ultima });
      } catch {
        // Sem conexão: a linha do item fica de fora, o resto do bipe segue.
      }
    }, 350);
    return () => {
      atual = false;
      clearTimeout(t);
    };
  }, [nomeDoItem]);
  const ultimaDoItem = doItem?.nome === nomeDoItem ? doItem.ultima : null;
  // Os que abrem o nome do produto vêm primeiro: com a lista grande, o item certo não pode ficar fora dos chips.
  const itensParaEscolher = itensDaLista
    .filter((i) => !i.comprado && i.nome !== nome)
    .sort((a, b) => Number(abreONome(b.nome, nomeDoProduto)) - Number(abreONome(a.nome, nomeDoProduto)))
    .slice(0, 4);
  const atual: Embalagem | null =
    precoNum !== null && tamNum !== null && pacoteNum !== null
      ? { preco: precoNum, tamanho: tamNum, unidade: un, pacote: pacoteNum }
      : null;
  // Compara com a última compra que tem tamanho (o preço dela também é o da embalagem). Sem tamanho dos dois lados, nada.
  const anterior = historico.find((h) => h.embalagem);
  const vs = atual && anterior?.embalagem ? compararComUltima(atual, comoEmbalagem(anterior.preco, anterior.embalagem)) : null;
  // Contra a última do ITEM (outra marca, outro tamanho): por base só quando os dois lados têm tamanho e a mesma dimensão.
  const vsItem =
    atual && ultimaDoItem && !ultimaDoItem.tipo && ultimaDoItem.embalagem
      ? compararComUltima(atual, comoEmbalagem(ultimaDoItem.preco, ultimaDoItem.embalagem))
      : null;
  // Por que o indicador não aparece (a pessoa não deve ficar sem saber).
  const semBase =
    atual && !vs && historico.length > 0
      ? anterior
        ? "Unidade diferente da última compra: não dá para comparar."
        : "Sem tamanho na compra anterior: a comparação começa nesta compra."
      : null;
  // "Comparar com…": compras anteriores do mesmo produto em outra embalagem (outro código de barras). Nada é gravado.
  const [parecidas, setParecidas] = useState<CompraParecida[] | null>(null);
  const [erroParecidas, setErroParecidas] = useState<string | null>(null);
  const [buscando, startBusca] = useTransition();
  function buscarParecidas() {
    setErroParecidas(null);
    startBusca(async () => {
      try {
        const r = await buscarComprasParecidas(nomeDoProduto, ean);
        if ("erro" in r) return setErroParecidas(r.erro);
        setParecidas(r.compras);
      } catch {
        setErroParecidas(SEM_CONEXAO);
      }
    });
  }
  const qtdNum = quantidadeDoBipe(qtd);
  const qtdOk = qtdNum !== "invalida";
  const multiplo = typeof qtdNum === "number" ? qtdNum : 1;

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  function noCarrinho(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    fd.set("ean", ean);
    const nome = String(fd.get("nome") ?? "").trim();
    if (!qtdOk) return setErro("Quantidade inválida: use um número inteiro de 1 a 99.");
    if (pacoteNum === null) return setErro("Unidades no pacote: use um número inteiro de 1 a 999.");
    setErro(null);
    startTransition(async () => {
      const r = await chamarAction(() => biparNoCarrinho(listaId, fd));
      if (r.error) return setErro(r.error);
      ref.current?.close();
      const valor = precoNum !== null ? ` · ${multiplo > 1 ? `${multiplo} × ` : ""}${fmtBRL(precoNum)}` : "";
      avisar(`${nome} no carrinho${valor}`, { rotulo: "Bipar o próximo", aoTocar: onProximo });
    });
  }

  function soNaLista(form: HTMLFormElement | null) {
    if (!form || pending || !form.reportValidity()) return;
    const nome = String(new FormData(form).get("nome") ?? "").trim();
    setErro(null);
    startTransition(async () => {
      const r = await chamarAction(() => adicionarItemNatural(listaId, nome, ean));
      if (r.error) return setErro(r.error);
      ref.current?.close();
      avisar(`Na lista: ${nome}`);
    });
  }

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={`bipado-${ean}`}
      onClose={onFechar}
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) ref.current?.close();
      }}
    >
      <div className="sheet-head">
        <h2 id={`bipado-${ean}`}>{produto ? produto.nome : "Produto novo"}</h2>
        <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
          <X size={20} aria-hidden />
        </button>
      </div>
      <form onSubmit={noCarrinho}>
        <div className="form-group">
          <label className="form-label" htmlFor={`bipado-nome-${ean}`}>
            Item da lista
          </label>
          <input
            id={`bipado-nome-${ean}`}
            name="nome"
            className="form-control"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            required
            maxLength={80}
            autoComplete="off"
            autoFocus={!produto}
            placeholder={produto ? "Qual item da lista é este?" : "Ex.: Leite integral 1L"}
          />
          {produto && <input type="hidden" name="produto" value={produto.nome} />}
          {produto?.marca && <input type="hidden" name="marca" value={produto.marca} />}
          {sugestaoAceita && sugestao && (
            <p className="form-hint">
              {sugestao.motivo === "codigo"
                ? "Sugerido: este código já está nesse item. Para trocar, apague o nome."
                : "Sugerido: o único item da lista que começa igual ao produto. Para trocar, apague o nome."}
            </p>
          )}
          {(produto || itensParaEscolher.length > 0) && (
            <div className="chips" role="group" aria-label="Escolher o item da lista">
              {(sugestaoAceita ? [] : itensParaEscolher).map((i) => (
                <button key={i.nome} type="button" className="chip" onClick={() => setNome(i.nome)}>
                  {i.nome}
                </button>
              ))}
              {produto && nome !== produto.nome && (
                <button type="button" className="chip" onClick={() => setNome(produto.nome.slice(0, 80))}>
                  Item novo, com o nome do produto
                </button>
              )}
            </div>
          )}
          {!produto && <p className="form-hint">Código {ean} ainda não conhecido: na próxima vez o app já reconhece.</p>}
          {produto?.sugerido && (
            <p className="form-hint">Produto reconhecido pelo Open Food Facts; o nome fica só para o app reconhecer o código.</p>
          )}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`bipado-qtd-${ean}`}>
            Quantidade
          </label>
          <div className="chips" role="group" aria-label="Quantidade">
            {["1", "2", "3"].map((n) => (
              <button key={n} type="button" className="chip" aria-pressed={qtd === n} onClick={() => setQtd(n)}>
                {n}
              </button>
            ))}
            <input
              id={`bipado-qtd-${ean}`}
              name="qtd"
              className="form-control"
              inputMode="numeric"
              autoComplete="off"
              value={qtd}
              onChange={(e) => setQtd(e.target.value)}
              aria-label="Outra quantidade"
              aria-invalid={!qtdOk}
              style={{ width: 72, minHeight: 44 }}
            />
          </div>
          {!qtdOk && <p className="form-hint">Use um número inteiro de 1 a 99.</p>}
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor={`bipado-preco-${ean}`}>
            Preço de cada embalagem (R$)
          </label>
          <input
            id={`bipado-preco-${ean}`}
            name="preco"
            className="form-control"
            inputMode="decimal"
            autoComplete="off"
            autoFocus={!!produto}
            value={preco}
            onChange={(e) => setPreco(e.target.value)}
            placeholder="0,00"
            pattern="^\d{1,6}([.,]\d{1,2})?$"
            title="Só o número, ex.: 5,90"
          />
          {precoNum !== null && multiplo > 1 && (
            <p className="form-hint">
              {multiplo} × {fmtBRL(precoNum)} = {fmtBRL(Math.round(precoNum * multiplo * 100) / 100)}
            </p>
          )}
          <p className="form-hint">Preço da embalagem inteira (a granel: tamanho 1 kg e o preço do kg). Promoção entra como foi paga.</p>
          <p className="form-hint">
            {textoHistorico ? `Este produto: ${textoHistorico}` : "Primeira vez: o preço de hoje começa o histórico deste produto."}
          </p>
          {ultimaDoItem && ultimaDoItem.ean !== ean && (
            <p className="form-hint">
              {nomeDoItem}, qualquer marca: última {textoDaUltimaDoItem(ultimaDoItem)}
              {atual &&
                (vsItem
                  ? vsItem.tipo === "igual"
                    ? " · custo igual ao de agora"
                    : ` · agora ${fmtPct(vsItem.pct)} ${vsItem.tipo === "menor" ? "mais barato" : "mais caro"}`
                  : " · não dá para comparar (falta tamanho ou a unidade é outra)")}
            </p>
          )}
          {ultimo !== null && preco === "" && (
            <button type="button" className="chip" onClick={() => setPreco(ultimo.toFixed(2).replace(".", ","))}>
              Mesmo preço: {fmtBRL(ultimo)}
            </button>
          )}
        </div>
        <div className="form-group">
          <input type="hidden" name="tam" value={tam} />
          <input type="hidden" name="un" value={tamNum !== null ? un : ""} />
          <input type="hidden" name="pct" value={pct} />
          {!editandoTam && tamNum !== null ? (
            <p className="form-hint" style={{ margin: 0 }}>
              Embalagem da última compra: {textoDoTamanho({ tamanho: tamNum, unidade: un, pacote: pacoteNum ?? 1 })}. Mudou?{" "}
              <button type="button" className="chip" onClick={() => setEditandoTam(true)}>
                Alterar
              </button>
            </p>
          ) : (
            <>
              <label className="form-label" htmlFor={`bipado-tam-${ean}`}>
                Tamanho da embalagem (opcional)
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  id={`bipado-tam-${ean}`}
                  className="form-control"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Ex.: 400"
                  value={tam}
                  onChange={(e) => setTam(e.target.value)}
                  aria-invalid={tam.trim() !== "" && tamNum === null}
                  style={{ flex: 1, minWidth: 0 }}
                />
                <select
                  className="form-control"
                  aria-label="Unidade do tamanho"
                  value={un}
                  onChange={(e) => setUn(e.target.value as UnidadeEmbalagem)}
                  style={{ width: 84 }}
                >
                  {UNIDADES.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              {tam.trim() !== "" && tamNum === null && <p className="form-hint">Use só o número, ex.: 400 ou 1,5.</p>}
              <label className="form-label" htmlFor={`bipado-pct-${ean}`} style={{ marginTop: 8 }}>
                Unidades no pacote (opcional)
              </label>
              <input
                id={`bipado-pct-${ean}`}
                className="form-control"
                inputMode="numeric"
                autoComplete="off"
                placeholder="Ex.: 12"
                value={pct}
                onChange={(e) => setPct(e.target.value)}
                aria-invalid={pacoteNum === null}
                style={{ width: 120 }}
              />
              {pacoteNum === null && <p className="form-hint">Use um número inteiro de 1 a 999.</p>}
              <p className="form-hint">
                {un === "m"
                  ? "Papel higiênico: tamanho de cada rolo em metros e, aqui, quantos rolos vêm. Confira também as folhas e a qualidade."
                  : "Tamanho de cada unidade. Pacote com várias (ex.: 12 rolos), diga quantas."}
              </p>
            </>
          )}
          <div aria-live="polite">
            {vs && (
              <p className="form-hint" style={{ fontWeight: 600 }}>
                {fmtCusto(vs.atual.valor)} / {BASE_DO_EIXO[vs.atual.eixo]}
                {vs.tipo === "igual"
                  ? ` · igual à última compra (${fmtCusto(vs.ultima.valor)})`
                  : ` · ${fmtPct(vs.pct)} ${vs.tipo === "menor" ? "mais barato" : "mais caro"} que a última compra (${fmtCusto(vs.ultima.valor)})`}
              </p>
            )}
            {semBase && <p className="form-hint">{semBase}</p>}
          </div>
          {atual && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="chip"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent<DetalheComparar>(EVENTO_COMPARAR, {
                      detail: { tamanho: tam, unidade: un, preco, pacote: pct },
                    }),
                  )
                }
              >
                <Scale size={14} aria-hidden /> Comparar com outra embalagem
              </button>
              {nomeDoProduto.trim() && (
                <button type="button" className="chip" disabled={buscando} onClick={buscarParecidas}>
                  {buscando ? "Buscando…" : "Comparar com compras parecidas"}
                </button>
              )}
            </div>
          )}
          {erroParecidas && <p className="form-hint">{erroParecidas}</p>}
          {parecidas !== null &&
            (parecidas.length === 0 ? (
              <p className="form-hint">
                Nenhuma compra parecida com tamanho registrado ainda. Compras anteriores sem tamanho ficam de fora.
              </p>
            ) : (
              <ul className="compra-lista" style={{ margin: "6px 0 0" }}>
                {parecidas.map((c) => {
                  const custo = custoNormalizado(comoEmbalagem(c.preco, c.embalagem));
                  const cmp = atual ? compararComUltima(atual, comoEmbalagem(c.preco, c.embalagem)) : null;
                  return (
                    <li key={`${c.ean}-${c.data}-${c.embalagem.tamanho}`} className="list-meta" style={{ padding: "4px 0" }}>
                      <strong>{c.nome}</strong> · {textoDoTamanho(c.embalagem)} · {fmtBRL(c.preco)} em {c.data.slice(8, 10)}/
                      {c.data.slice(5, 7)}
                      {custo && ` · ${fmtCusto(custo.valor)} / ${BASE_DO_EIXO[custo.eixo]}`}
                      {cmp && (
                        <span style={{ display: "block", fontWeight: 600 }}>
                          {cmp.tipo === "igual"
                            ? "Agora: praticamente o mesmo custo."
                            : cmp.pct < 5
                              ? `Agora: diferença pequena (${fmtPct(cmp.pct)} ${cmp.tipo === "menor" ? "mais barato" : "mais caro"}). Veja marca e qualidade.`
                              : `Agora: ${fmtPct(cmp.pct)} ${cmp.tipo === "menor" ? "mais barato" : "mais caro"} por ${BASE_DO_EIXO[cmp.atual.eixo]}.`}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            ))}
        </div>
        {erro && (
          <p className="login-error" role="alert">
            {erro}
          </p>
        )}
        <button type="submit" className="btn-submit" disabled={pending}>
          <ShoppingCart size={18} aria-hidden /> No carrinho
        </button>
        <button
          type="button"
          className="row-action-btn"
          style={{ width: "100%", marginTop: 8 }}
          disabled={pending}
          onClick={(ev) => soNaLista(ev.currentTarget.form)}
        >
          Só pôr na lista (vou comprar depois)
        </button>
      </form>
    </dialog>
  );
}
