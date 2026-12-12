"use client";

import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { ShoppingBag, User, Users, X } from "lucide-react";
import { desfazerCompra, finalizarCompraNoMercado, limparComprados, type GastoParecido } from "@/app/(app)/compras/actions";
import { dadosParaLancar, type DadosParaLancar } from "@/app/(app)/lancamentos/rapido-actions";
import { CamposPagamento, usePagamento } from "@/components/compras/PagamentoDaCompra";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import { EVENTO_DIVIDIR } from "@/lib/racha";
import type { ItemDaDivisaoNaTela } from "@/components/compras/DividirConta";
import { encerrarCompra, EVENTO_FINALIZAR, lerInicioDaCompra } from "@/components/compras/ModoMercado";
import { tempoDeCompra } from "@/lib/compras";
import { ChipsPagador } from "@/components/lancamentos/ChipsPagador";
import type { Categoria, HouseholdMember, ResponsavelTipo } from "@/lib/supabase/types";

interface Props {
  listaId: string;
  nomeLista: string;
  // false = a lista é de algumas pessoas: o gasto nasce "só meu" e sem o nome da lista, que a família não deve ver.
  listaDaFamilia: boolean;
  // Total do carrinho, só quando todos os itens têm preço; senão null (a soma parcial subestimaria o gasto).
  totalCarrinho: number | null;
  semPreco: number;
  // O que está no carrinho agora; o modal guarda o de quando abriu (a divisão usa os itens depois de eles saírem).
  noCarrinho: ItemDaDivisaoNaTela[];
  // Ids que sobraram fora do carrinho (a comprar, "Não tinha" e "Depois").
  sobras: string[];
  // Lista com participantes: depois de lançar, a divisão abre sozinha.
  temDivisao: boolean;
  categorias: Pick<Categoria, "id" | "nome" | "nivel1">[];
  members: HouseholdMember[];
  meuMembroId: string;
  categoriaSugeridaId?: string;
}

// Fechamento de Compra Fricção Zero:
// - Smart Defaults: da família, pago por mim (toggle 1 toque com inicial do parceiro), categoria Mercado e a forma, a
//   conta ou o cartão da última vez.
// - Chips clicáveis em vez de <select> escondido.
// - Máscara automática de moeda estilo app de banco (inputMode="numeric", da direita para a esquerda).
export function FinalizarCompraModal({
  listaId,
  nomeLista,
  listaDaFamilia,
  totalCarrinho,
  semPreco,
  noCarrinho,
  sobras,
  temDivisao,
  categorias,
  members,
  meuMembroId,
  categoriaSugeridaId,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const idBase = useId();
  const [pending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const catPadrao = categoriaSugeridaId ?? categorias[0]?.id ?? "";
  const [valorMoeda, setValorMoeda] = useState<number>(totalCarrinho ?? 0);
  const [parecido, setParecido] = useState<GastoParecido | null>(null);
  const [categoriaId, setCategoriaId] = useState(catPadrao);
  const [respType, setRespType] = useState<ResponsavelTipo>(members.length > 1 && listaDaFamilia ? "casal" : "member");
  const [pagoPor, setPagoPor] = useState(meuMembroId);
  const [comprados, setComprados] = useState<ItemDaDivisaoNaTela[]>([]);
  const itens = comprados.map((i) => i.id);
  // Quem abriu a divisão daqui a vê de novo depois de lançar, para ela ser gravada.
  const dividiu = useRef(false);
  const [dados, setDados] = useState<DadosParaLancar | null>(null);
  const pagamento = usePagamento(dados, respType);
  const [duracao, setDuracao] = useState<string | null>(null);
  const [aDescartar, setADescartar] = useState<string[]>([]);
  const [naoLevados, setNaoLevados] = useState<string[]>([]);

  function abrir() {
    setErro(null);
    setValorMoeda(totalCarrinho ?? 0);
    setParecido(null);
    if (!categoriaId && catPadrao) setCategoriaId(catPadrao);
    dividiu.current = false;
    setComprados(noCarrinho);
    setNaoLevados(sobras);
    setADescartar([]); // o padrão é manter na lista
    const inicio = lerInicioDaCompra(listaId);
    setDuracao(inicio ? tempoDeCompra(inicio, Date.now()) : null);
    ref.current?.showModal();
    // Formas, contas e cartões: relidos a cada abertura.
    void chamarAction(() => dadosParaLancar()).then((r) => {
      if (r.error || !("dados" in r) || !r.dados) setErro(r.error ?? "Não foi possível carregar as formas de pagamento.");
      else setDados(r.dados);
    });
  }

  // A barra do modo mercado abre esta mesma folha.
  const abrirRef = useRef(abrir);
  useEffect(() => {
    abrirRef.current = abrir;
  });
  useEffect(() => {
    const aoPedir = () => abrirRef.current();
    window.addEventListener(EVENTO_FINALIZAR, aoPedir);
    return () => window.removeEventListener(EVENTO_FINALIZAR, aoPedir);
  }, []);

  function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (valorMoeda <= 0) {
      setErro("Informe o valor final pago.");
      return;
    }
    if (pagamento.falta) {
      setErro(pagamento.falta);
      return;
    }
    const dados = new FormData(e.currentTarget);
    pagamento.preencher(dados);
    for (const id of itens) dados.append("item", id);
    for (const id of aDescartar) dados.append("descartar", id);
    dados.set("valor", valorMoeda.toFixed(2));
    dados.set("categoriaId", categoriaId);
    dados.set("respType", respType);
    dados.set("pago_por", pagoPor);
    // Com a pergunta na tela, o botão de envio é o "Não, é outra compra".
    if (parecido) dados.set("outraCompra", "1");

    startTransition(async () => {
      const r = await chamarAction(() => finalizarCompraNoMercado(listaId, dados));
      const id = "lancamentoId" in r ? r.lancamentoId : undefined;
      if (!id) {
        const achado = "parecido" in r ? r.parecido : undefined;
        if (achado) setParecido(achado);
        setErro(achado ? null : r.error);
        return;
      }
      ref.current?.close();
      encerrarCompra(listaId); // compra fechada: o "Estou no mercado" desliga
      if (temDivisao || dividiu.current) {
        window.dispatchEvent(
          new CustomEvent(EVENTO_DIVIDIR, { detail: { valor: valorMoeda, lancamentoId: id, itens: comprados, pagadorId: pagoPor } }),
        );
      }
      avisar(r.error ?? `Compra finalizada · ${fmtBRL(valorMoeda)} lançado!`, {
        rotulo: "Desfazer",
        aoTocar: () => {
          startTransition(async () => {
            const { error } = await chamarAction(() => desfazerCompra(id));
            if (error) avisar(error);
          });
        },
      }, r.error ? undefined : "ok");
    });
  }

  function soLimpar() {
    startTransition(async () => {
      const { error } = await chamarAction(() => limparComprados(listaId, itens));
      if (error) return setErro(error);
      ref.current?.close();
      avisar("Carrinho limpo. Nenhum gasto novo foi lançado.", undefined, "ok");
    });
  }

  // Mostra até 6 categorias principais em Chips (incluindo sempre a sugerida do mercado)
  const categoriasChips = categorias.slice(0, 6);
  if (categoriaSugeridaId && !categoriasChips.some((c) => c.id === categoriaSugeridaId)) {
    const sug = categorias.find((c) => c.id === categoriaSugeridaId);
    if (sug) categoriasChips[0] = sug;
  }

  return (
    <>
      <button type="button" className="row-action-btn pago compra-finalizar-botao" onClick={abrir}>
        <ShoppingBag size={16} aria-hidden /> Finalizar compra
        {totalCarrinho ? ` (${fmtBRL(totalCarrinho)})` : ""}
      </button>

      <dialog ref={ref} className="sheet" aria-labelledby={`${idBase}-titulo`}>
        <div className="sheet-head">
          <h2 id={`${idBase}-titulo`}>Finalizar · {nomeLista}</h2>
          <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </div>

        <form onSubmit={salvar}>
          <p className="compra-resumo">
            {itens.length} {itens.length === 1 ? "item" : "itens"} no carrinho
            {duracao && ` · ${duracao} de compra`}
          </p>
          {naoLevados.length > 0 && (
            <div className="form-group">
              <span className="form-label">
                {naoLevados.length === 1 ? "1 item não foi comprado" : `${naoLevados.length} itens não foram comprados`}
              </span>
              <div className="segmento" role="group" aria-label="Itens não comprados">
                <button type="button" aria-pressed={aDescartar.length === 0} onClick={() => setADescartar([])}>
                  Ficam na lista
                </button>
                <button type="button" aria-pressed={aDescartar.length > 0} onClick={() => setADescartar(naoLevados)}>
                  Descartar
                </button>
              </div>
              {aDescartar.length > 0 && <p className="form-hint">Descartar apaga esses itens; o “Desfazer” não os traz de volta.</p>}
            </div>
          )}
          <input type="hidden" name="descricao" value={listaDaFamilia ? nomeLista : "Mercado"} />
          <input type="hidden" name="abastecerDespensa" value="1" />

          {/* Valor com máscara estilo app de banco (inputMode="numeric") */}
          <div className="form-group">
            <label className="form-label" htmlFor={`${idBase}-valor`}>
              Valor final pago
            </label>
            <input
              id={`${idBase}-valor`}
              type="text"
              inputMode="numeric"
              className="form-control"
              value={valorMoeda > 0 ? `R$ ${formatarCentavosBRL(valorMoeda)}` : ""}
              onChange={(e) => {
                setValorMoeda(digitosParaValor(e.target.value));
                setParecido(null);
              }}
              placeholder="R$ 0,00"
              style={{ fontSize: 20, fontWeight: 800, color: "var(--casal)" }}
              required
            />
            {semPreco > 0 && (
              <p className="form-hint">
                {semPreco === 1 ? "1 item sem preço" : `${semPreco} itens sem preço`}: digite o total pago.
              </p>
            )}
            {/* Churrasco e afins: dividir o valor pago entre quem participou, sem sair daqui. */}
            <button
              type="button"
              className="row-action-btn"
              style={{ marginTop: 6 }}
              disabled={valorMoeda <= 0}
              onClick={() => {
                dividiu.current = true;
                window.dispatchEvent(
                  new CustomEvent(EVENTO_DIVIDIR, { detail: { valor: valorMoeda, itens: comprados, pagadorId: pagoPor } }),
                );
              }}
            >
              <Users size={16} aria-hidden /> Dividir este valor entre pessoas
            </button>
          </div>

          {/* Quem pagou: Toggle de 1 toque com inicial do parceiro */}
          {members.length > 1 && (
            <div className="form-group">
              <span className="form-label">Quem pagou (1 toque para trocar)</span>
              <ChipsPagador
                opcoes={members.map((m) => ({ id: m.id, nome: m.profiles?.display_name ?? "Parceiro" }))}
                valor={pagoPor}
                onChange={setPagoPor}
              />
            </div>
          )}

          {/* De quem é. A proporção não se pergunta: a Divisão da casa usa a parte combinada de cada um, e o servidor
              grava 50/50 só porque o banco exige o campo em gasto da família. */}
          <div className="form-group">
            <span className="form-label">De quem é</span>
            <div className="chips" role="group" aria-label="De quem é">
              <button
                type="button"
                className="chip"
                aria-pressed={respType === "casal"}
                onClick={() => setRespType("casal")}
              >
                <Users size={14} aria-hidden /> Da família
              </button>
              <button
                type="button"
                className="chip"
                aria-pressed={respType === "member"}
                onClick={() => setRespType("member")}
              >
                <User size={14} aria-hidden /> Individual (só meu)
              </button>
            </div>
          </div>

          <CamposPagamento p={pagamento} />

          {/* Categoria em Chips */}
          <div className="form-group">
            <span className="form-label">Categoria</span>
            <div className="chips" role="group" aria-label="Categoria financeira">
              {categoriasChips.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="chip"
                  aria-pressed={categoriaId === c.id}
                  onClick={() => setCategoriaId(c.id)}
                >
                  {c.nome}
                </button>
              ))}
            </div>
          </div>

          {erro && (
            <p className="login-error" role="alert">
              {erro}
            </p>
          )}

          {parecido && (
            <div className="form-group" role="alert">
              <p>
                Já existe um gasto parecido: {parecido.descricao}, {fmtBRL(parecido.valor)}, em {fmtDataBR(parecido.data)}.
                É a mesma compra?
              </p>
              <button type="button" className="row-action-btn pago" disabled={pending} onClick={soLimpar}>
                Sim, só limpar o carrinho
              </button>
              <p className="form-hint">Limpar não lança gasto nem atualiza a despensa.</p>
            </div>
          )}

          <button type="submit" className="btn-submit" disabled={pending || !dados}>
            {pending
              ? "Finalizando…"
              : parecido
                ? `Não, é outra compra: lançar ${fmtBRL(valorMoeda)}`
                : `Confirmar ${valorMoeda > 0 ? fmtBRL(valorMoeda) : ""}`}
          </button>
        </form>
      </dialog>
    </>
  );
}
