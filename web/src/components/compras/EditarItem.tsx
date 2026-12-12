"use client";

import { useId, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Ban, Barcode, Check, Hourglass, Minus, Plus, Scale, Trash2, X } from "lucide-react";
import { editarItem } from "@/app/(app)/compras/actions";
import { buscarUltimaDoItem } from "@/app/(app)/compras/produto-actions";
import { chamarAction } from "@/lib/chamar-action";
import {
  mudarTipoDePreco,
  passoQuantidade,
  quantidadeEhTamanho,
  resumoDoPreco,
  SECOES,
  tipoDePreco,
  totalDaLinha,
  multiplicadorQuantidade,
  type QuantidadeEEmbalagem,
  type TipoDePreco,
} from "@/lib/compras";
import { compararComUltima, EVENTO_COMPARAR, fmtPct, type DetalheComparar, type EmbalagemEscolhida } from "@/lib/embalagem";
import { fmtBRL } from "@/lib/format";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import { tamanhoDe, textoDaUltimaDoItem, textoDoTamanho, type PrecoPago, type Produto, type Tamanho, type UltimaDoItem } from "@/lib/produtos";
import type { ItemCompra } from "@/lib/supabase/types";
import { BarcodeScannerModal } from "./BarcodeScannerModal";

interface Props {
  item: ItemCompra;
  onRemover: () => void;
  children: ReactNode; // o nome e o resumo na linha: tocar neles abre a ficha
}

const TIPOS: [TipoDePreco, string][] = [
  ["pacote", "Do pacote"],
  ["kg", "Por kg"],
  ["l", "Por litro"],
];

type Marca = "comprei" | "nao_tinha" | "depois";

const MARCAS: [Marca, string, typeof Check][] = [
  ["comprei", "Comprei", Check],
  ["nao_tinha", "Não tinha", Ban],
  ["depois", "Depois", Hourglass],
];

const mesmaEmbalagem = (a: Tamanho | null, b: Tamanho | null) =>
  a?.tamanho === b?.tamanho && a?.unidade === b?.unidade && a?.pacote === b?.pacote;

// Ficha do item. Nada é gravado até o Salvar: bipar e comparar só preenchem os campos.
export function EditarItem({ item, onRemover, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titulo = useId();
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const original = tamanhoDe(item.pack_size, item.pack_unit, item.pack_count);
  const [nome, setNome] = useState(item.nome);
  const [qtd, setQtd] = useState(item.quantidade ?? "");
  const [preco, setPreco] = useState(item.preco ?? 0);
  const [secao, setSecao] = useState<ItemCompra["secao"]>(item.secao);
  const [obs, setObs] = useState(item.obs ?? "");
  const [embalagem, setEmbalagem] = useState<Tamanho | null>(original);
  const [ean, setEan] = useState<string | null>(item.ean ?? null);
  const [lido, setLido] = useState<{ nome: string | null; ultimo: number | null; doItem?: UltimaDoItem | null } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const tipo = tipoDePreco(qtd);
  const marcaAtual: Marca | null = item.comprado_em ? "comprei" : (item.situacao ?? null);

  function abrir() {
    setErro(null);
    setAviso(null);
    setLido(null);
    setNome(item.nome);
    setQtd(item.quantidade ?? "");
    setPreco(item.preco ?? 0);
    setSecao(item.secao);
    setObs(item.obs ?? "");
    setEmbalagem(original);
    setEan(item.ean ?? null);
    ref.current?.showModal();
    // A seção do item já aparece na linha que rola de lado (sem rolar a folha).
    requestAnimationFrame(() => {
      const faixa = ref.current?.querySelector<HTMLElement>(".ficha-secao .chips");
      const escolhida = faixa?.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!faixa || !escolhida) return;
      const sobra = (faixa.clientWidth - escolhida.offsetWidth) / 2;
      faixa.scrollLeft += escolhida.getBoundingClientRect().left - faixa.getBoundingClientRect().left - sobra;
    });
  }

  function fechar() {
    setLendo(false);
    ref.current?.close();
  }

  const aplicar = (r: QuantidadeEEmbalagem) => {
    setQtd(r.quantidade);
    setEmbalagem(r.embalagem);
  };

  function aoLer({ ean: codigo, produto, historico }: { ean: string; produto: Produto | null; historico: PrecoPago[] }) {
    setLendo(false);
    if (ean && ean !== codigo && !window.confirm("Este item já tem outro código de barras. Trocar pelo que você leu agora?")) return;
    const trocou = ean !== null && ean !== codigo;
    const pago = historico.find((h) => (h.tipo ?? "pacote") === tipo)?.preco ?? (tipo === "pacote" ? produto?.ultimoPreco : null);
    const conhecida = produto?.embalagem ?? historico.find((h) => h.embalagem)?.embalagem ?? null;
    // Preço por kg não tem tamanho de pacote. No resto, o tamanho do código lido entra se não havia um (ou se o código mudou).
    if (tipo === "pacote" && (trocou || !embalagem)) setEmbalagem(conhecida);
    setEan(codigo);
    setAviso(null);
    setLido({ nome: produto?.nome ?? null, ultimo: pago ?? null });
    // Mesmo item, qualquer marca: a última compra do item pelo nome (só leitura). Sem resposta, a linha só não aparece.
    buscarUltimaDoItem(item.nome)
      .then((r) => {
        if ("ultima" in r) setLido((l) => (l ? { ...l, doItem: r.ultima } : l));
      })
      .catch(() => {});
  }

  function usarDaComparacao({ preco: escolhido, embalagem: nova, doItem }: EmbalagemEscolhida) {
    setPreco(escolhido);
    // Item por kg/litro e preço escolhido de 1 kg/1 litro: muda só o preço, o peso fica.
    if (tipo !== "pacote" && nova?.tamanho === 1 && nova.unidade === tipo && nova.pacote === 1) return;
    const avisos: string[] = [];
    // O preço comparado é o de um pacote: peso na quantidade vira 1 pacote; contagem ("3 un") fica.
    if (tipo !== "pacote" || quantidadeEhTamanho(qtd)) {
      setQtd("1");
      if (tipo !== "pacote") avisos.push("A quantidade passou a 1 pacote.");
    }
    // O código bipado é de uma embalagem: se a escolhida é outra, ele não pode levar este preço para o histórico dela.
    if (ean && (!doItem || (embalagem && !mesmaEmbalagem(embalagem, nova)))) {
      setEan(null);
      avisos.push("O código de barras era de outra embalagem e sai ao salvar. Bipe a que você levou.");
    }
    setAviso(avisos.join(" ") || null);
    setEmbalagem(nova);
  }

  function comparar() {
    const base = tipo === "pacote" ? embalagem : { tamanho: 1, unidade: tipo, pacote: 1 };
    window.dispatchEvent(
      new CustomEvent<DetalheComparar>(EVENTO_COMPARAR, {
        detail: {
          zerar: true,
          tamanho: base ? String(base.tamanho).replace(".", ",") : "",
          unidade: base?.unidade ?? "g",
          preco: preco > 0 ? preco.toFixed(2).replace(".", ",") : "",
          pacote: base && base.pacote > 1 ? String(base.pacote) : "",
          aoUsar: usarDaComparacao,
        },
      }),
    );
  }

  // Com `marca`, salva a ficha e marca o item num toque; tocar na marca que já está volta o item para a lista.
  function gravar(marca?: Marca) {
    const dados = new FormData();
    dados.set("nome", nome);
    dados.set("quantidade", qtd);
    dados.set("secao", secao);
    dados.set("preco", preco > 0 ? preco.toFixed(2) : "");
    // Só quando mudou, como o código: não desfaz o que a outra pessoa escreveu.
    if (obs.trim() !== (item.obs ?? "")) dados.set("obs", obs.trim());
    if (marca) dados.set("estado", marca === marcaAtual ? "pendente" : marca);
    if (item.comprado_em) dados.set("noCarrinho", "1");
    // Código e tamanho só vão quando mudaram: o que a outra pessoa gravou não é desfeito por uma ficha aberta antes.
    if (ean !== (item.ean ?? null)) dados.set("ean", ean ?? "");
    if (!mesmaEmbalagem(embalagem, original)) {
      dados.set("tam", embalagem ? String(embalagem.tamanho) : "");
      dados.set("un", embalagem?.unidade ?? "");
      dados.set("pct", embalagem ? String(embalagem.pacote) : "");
    }
    startTransition(async () => {
      const { error } = await chamarAction(() => editarItem(item.id, dados));
      setErro(error);
      if (!error) fechar();
    });
  }

  function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    gravar();
  }

  const unidadeDoTipo = tipo === "kg" ? "kg" : "litro";

  return (
    <>
      <button type="button" className="compra-abrir" aria-haspopup="dialog" aria-label={`Abrir ficha de ${item.nome}`} onClick={abrir}>
        {children}
      </button>
      <dialog ref={ref} className="sheet ficha" aria-labelledby={titulo} onClose={() => setLendo(false)}>
        <div className="sheet-head">
          <h2 id={titulo}>Ficha do item</h2>
          <button type="button" className="sheet-close" aria-label="Fechar" onClick={fechar}>
            <X size={20} aria-hidden />
          </button>
        </div>
        <div className="compra-ficha-acoes">
          <button type="button" className="row-action-btn" onClick={() => setLendo(true)}>
            <Barcode size={18} aria-hidden /> Bipar código
          </button>
          <button type="button" className="row-action-btn" onClick={comparar}>
            <Scale size={18} aria-hidden /> Comparar
          </button>
        </div>
        <div aria-live="polite">
          {lido && (
            <p className="form-hint" style={{ margin: 0 }}>
              Lido: {lido.nome ?? "produto ainda sem nome"}. O nome, a quantidade e o preço do item continuam como estão.
            </p>
          )}
          {lido?.doItem && (
            <p className="form-hint" style={{ margin: 0 }}>
              {item.nome}, qualquer marca: última {textoDaUltimaDoItem(lido.doItem)}
              {embalagem && preco > 0 && tipo === "pacote" && !lido.doItem.tipo && lido.doItem.embalagem
                ? (() => {
                    const vs = compararComUltima(
                      { preco, ...embalagem },
                      { preco: lido.doItem.preco, ...lido.doItem.embalagem },
                    );
                    return vs
                      ? vs.tipo === "igual"
                        ? " · custo igual ao deste item"
                        : ` · este item está ${fmtPct(vs.pct)} ${vs.tipo === "menor" ? "mais barato" : "mais caro"}`
                      : " · não dá para comparar (unidade diferente)";
                  })()
                : ""}
            </p>
          )}
          {lido?.ultimo != null && (
            <button type="button" className="chip" onClick={() => setPreco(lido.ultimo!)}>
              Último pago: {fmtBRL(lido.ultimo)}
            </button>
          )}
          {aviso && (
            <p className="form-hint" style={{ margin: 0 }}>
              {aviso}
            </p>
          )}
        </div>
        <form onSubmit={salvar}>
          <div className="form-group">
            <label className="form-label" htmlFor={`${titulo}-nome`}>
              Item
            </label>
            <input
              id={`${titulo}-nome`}
              className="form-control"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              maxLength={80}
              autoComplete="off"
              required
            />
          </div>
          <div className="form-group">
            <span className="form-label">O preço é</span>
            <div className="segmento" role="group" aria-label="O preço é">
              {TIPOS.map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  aria-pressed={tipo === valor}
                  onClick={() => aplicar(mudarTipoDePreco(qtd, embalagem, valor))}
                >
                  {rotulo}
                </button>
              ))}
            </div>
          </div>
          <div className="form-group ficha-qtd">
            <label className="form-label" htmlFor={`${titulo}-qtd`}>
              Quantidade <span>(opcional)</span>
            </label>
            <div className="compra-passo">
              <button type="button" aria-label="Diminuir quantidade" onClick={() => aplicar(passoQuantidade(qtd, embalagem, -1))}>
                <Minus size={18} aria-hidden />
              </button>
              <input
                id={`${titulo}-qtd`}
                className="form-control"
                value={qtd}
                onChange={(e) => setQtd(e.target.value)}
                placeholder="1"
                maxLength={30}
                autoComplete="off"
              />
              <button type="button" aria-label="Aumentar quantidade" onClick={() => aplicar(passoQuantidade(qtd, embalagem, 1))}>
                <Plus size={18} aria-hidden />
              </button>
            </div>
            {tipo === "pacote" && embalagem && <p className="form-hint">Cada pacote: {textoDoTamanho(embalagem)}</p>}
          </div>
          <div className="form-group ficha-preco">
            <label className="form-label" htmlFor={`${titulo}-preco`}>
              {tipo === "pacote" ? "Preço de cada um, em R$" : `Preço do ${unidadeDoTipo}, em R$`} <span>(opcional)</span>
            </label>
            <input
              id={`${titulo}-preco`}
              type="text"
              inputMode="decimal"
              className="form-control"
              value={preco > 0 ? formatarCentavosBRL(preco) : ""}
              onChange={(e) => setPreco(digitosParaValor(e.target.value))}
              placeholder="0,00"
            />
            {preco > 0 && (
              <p className="form-hint">
                {tipo === "pacote" ? (
                  <>
                    {String(multiplicadorQuantidade(qtd)).replace(".", ",")} × {fmtBRL(preco)} ={" "}
                    <strong>{fmtBRL(totalDaLinha(preco, qtd))}</strong>
                  </>
                ) : (
                  <>
                    {qtd.trim()}: <strong>{resumoDoPreco(preco, qtd)}</strong>
                  </>
                )}
              </p>
            )}
          </div>
          <div className="form-group ficha-secao">
            <span className="form-label">Seção do mercado</span>
            <div className="chips" role="group" aria-label="Seção do mercado">
              {SECOES.map((s) => (
                <button key={s} type="button" className="chip" aria-pressed={secao === s} onClick={() => setSecao(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor={`${titulo}-obs`}>
              Observação <span>(opcional)</span>
            </label>
            <input
              id={`${titulo}-obs`}
              className="form-control"
              value={obs}
              onChange={(e) => setObs(e.target.value)}
              placeholder="Ex.: sem lactose, a marca de sempre"
              maxLength={200}
              autoComplete="off"
            />
          </div>
          {/* Os três blocos se explicam na tela; o nome do grupo fica para o leitor de tela. */}
          <div className="marcas" role="group" aria-label="Neste mercado">
            {/* type="button": o Enter num campo continua sendo o Salvar. */}
            {MARCAS.map(([marca, rotulo, Icone]) => (
              <button
                key={marca}
                type="button"
                className={`marca marca-${marca}`}
                aria-pressed={marcaAtual === marca}
                disabled={pending}
                onClick={() => gravar(marca)}
              >
                <Icone size={20} aria-hidden />
                {rotulo}
              </button>
            ))}
          </div>
          <div className="ficha-rodape">
            {erro && (
              <p className="login-error" role="alert">
                {erro}
              </p>
            )}
            {erro && ean !== null && ean !== (item.ean ?? null) && (
              <button
                type="button"
                className="chip"
                onClick={() => {
                  setEan(item.ean ?? null);
                  setEmbalagem(original);
                  setLido(null);
                  setErro(null);
                }}
              >
                Descartar o código lido
              </button>
            )}
            <button
              type="button"
              className="row-action-btn excluir"
              onClick={() => {
                fechar();
                onRemover();
              }}
            >
              <Trash2 size={16} aria-hidden /> Remover da lista
            </button>
            <button type="submit" className="btn-submit" disabled={pending}>
              Salvar
            </button>
          </div>
        </form>
      </dialog>
      <BarcodeScannerModal aberto={lendo} onFechar={() => setLendo(false)} onProduto={aoLer} />
    </>
  );
}
