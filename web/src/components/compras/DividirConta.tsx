"use client";

import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { Check, Plus, Send, Users, X } from "lucide-react";
import { salvarDivisao } from "@/app/(app)/compras/listas-actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { fmtBRL } from "@/lib/format";
import { MAX_PARTICIPANTES, type Participante } from "@/lib/listas";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import {
  dividirIgual,
  dividirPorItem,
  dividirPorPesos,
  EVENTO_DIVIDIR,
  limparNome,
  quemDeveAQuem,
  textoDaDivisao,
} from "@/lib/racha";

interface Pessoa extends Participante {
  entra: boolean;
}

export interface ItemDaDivisaoNaTela {
  id: string;
  nome: string;
  total: number; // 0 = sem preço
}

type Modo = "igual" | "partes" | "item";
const MODOS: [Modo, string][] = [
  ["igual", "Igual"],
  ["partes", "Por partes"],
  ["item", "Por item"],
];

const CHAVE_PIX = "fundo:pix";
const dinheiro = (v: number) => (v > 0 ? `R$ ${formatarCentavosBRL(v)}` : "");
const centavos = (v: number) => Math.round(v * 100);
const alternar = (nomes: string[], nome: string) =>
  nomes.includes(nome) ? nomes.filter((n) => n !== nome) : [...nomes, nome];

export function BotaoDividir() {
  return (
    <button type="button" className="row-action-btn" onClick={() => window.dispatchEvent(new CustomEvent(EVENTO_DIVIDIR))}>
      <Users size={16} aria-hidden /> Dividir a conta
    </button>
  );
}

interface Props {
  listaId: string;
  nomeLista: string;
  // Carrinho, se já tem algo nele; senão o previsto da lista (dá para cobrar antes de comprar).
  valorSugerido: number;
  semPreco: number;
  itens: ItemDaDivisaoNaTela[];
  // Com itens no carrinho e outros ainda por pegar, dá para cobrar a lista toda (previsto) antes de comprar.
  listaToda?: { valor: number; itens: ItemDaDivisaoNaTela[] };
  familia: { id: string; nome: string }[];
  participantes: Participante[];
  meuMembroId: string;
}

// Divisão da compra: igual, por partes ou por item; quem pagou (um ou mais) e quem passa quanto para quem. As somas
// fecham nos centavos. Depois de finalizada a compra, a divisão fica gravada junto do gasto (só registro).
export function DividirConta({
  listaId,
  nomeLista,
  valorSugerido,
  semPreco,
  itens,
  listaToda,
  familia,
  participantes,
  meuMembroId,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const idBase = useId();
  const [valor, setValor] = useState(0);
  const [lancamentoId, setLancamentoId] = useState<string | undefined>();
  const [doFinalizar, setDoFinalizar] = useState(false);
  const [lista, setLista] = useState<ItemDaDivisaoNaTela[]>([]);
  const [tudo, setTudo] = useState(false); // a lista toda, em vez de só o carrinho
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [modo, setModo] = useState<Modo>("igual");
  const [marcas, setMarcas] = useState<Record<string, string[]>>({}); // item → nomes que consumiram
  const [precos, setPrecos] = useState<Record<string, number>>({}); // item sem preço: digitado só para dividir
  const [pagadores, setPagadores] = useState<string[]>([]);
  const [pagadorDoGasto, setPagadorDoGasto] = useState<string | undefined>(); // quem o Finalizar disse que pagou
  const [pagos, setPagos] = useState<Record<string, number>>({});
  const [novo, setNovo] = useState("");
  const [pix, setPix] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // O evento chega depois de a página poder ter se atualizado: o que ele usa fica numa referência.
  const agoraRef = useRef({ valorSugerido, itens, familia, participantes });
  useEffect(() => {
    agoraRef.current = { valorSugerido, itens, familia, participantes };
  });

  // O que veio do servidor da última vez e o gasto da abertura anterior: mudou um deles, o que estava na tela é velho.
  const doServidor = useRef("");
  const gastoAnterior = useRef<string | undefined>(undefined);

  useEffect(() => {
    const abrir = (e: Event) => {
      const d = (
        e as CustomEvent<{
          valor?: number;
          lancamentoId?: string;
          itens?: ItemDaDivisaoNaTela[];
          pagadorId?: string;
        } | null>
      ).detail;
      const agora = agoraRef.current;
      const assinatura = JSON.stringify(agora.participantes);
      const mudouNoServidor = assinatura !== doServidor.current;
      doServidor.current = assinatura;
      // Outra compra: marcas, preços digitados e pagadores da anterior não valem.
      const outraCompra = gastoAnterior.current !== undefined && gastoAnterior.current !== d?.lancamentoId;
      gastoAnterior.current = d?.lancamentoId;
      if (outraCompra) {
        setMarcas({});
        setPrecos({});
      }
      setPagadorDoGasto(d?.pagadorId);
      setPagos((p) => (outraCompra || d?.pagadorId ? {} : p));
      // Com um pagador só, vale o que o Finalizar informou; vários escolhidos aqui continuam.
      setPagadores((p) => (outraCompra || (d?.pagadorId && p.length <= 1) ? [] : p));
      setValor(centavos(d?.valor ?? agora.valorSugerido) / 100);
      setDoFinalizar(d?.valor != null);
      setLancamentoId(d?.lancamentoId);
      setLista(d?.itens ?? agora.itens);
      setTudo(false);
      // Participantes da lista; sem nenhum, a família. O que a pessoa mexeu nesta tela continua enquanto a lista no
      // servidor for a mesma. Quem pagou aparece mesmo sem participar.
      setPessoas((antes) => {
        const paraPessoa = (m: { id: string; nome: string }) => ({ membro_id: m.id, nome: m.nome.slice(0, 40), partes: 1 });
        const base: Participante[] = agora.participantes.length ? agora.participantes : agora.familia.map(paraPessoa);
        const pessoas = antes.length && !mudouNoServidor ? antes : base.map((p) => ({ ...p, entra: true }));
        const pagador = agora.familia.find((m) => m.id === d?.pagadorId);
        if (!pagador || pessoas.some((p) => p.membro_id === pagador.id)) return pessoas;
        return [...pessoas, { ...paraPessoa(pagador), entra: false }];
      });
      setErro(null);
      setNovo("");
      try {
        setPix(localStorage.getItem(CHAVE_PIX) ?? "");
      } catch {
        // sem armazenamento: o Pix vale só agora
      }
      ref.current?.showModal();
    };
    window.addEventListener(EVENTO_DIVIDIR, abrir);
    return () => window.removeEventListener(EVENTO_DIVIDIR, abrir);
  }, []);

  function cobrar(aListaToda: boolean) {
    if (!listaToda) return;
    setTudo(aListaToda);
    setLista(aListaToda ? listaToda.itens : itens);
    setValor(centavos(aListaToda ? listaToda.valor : valorSugerido) / 100);
  }
  const semPrecoNaTela = tudo ? (listaToda?.itens.filter((i) => i.total <= 0).length ?? 0) : semPreco;

  const entram = pessoas.filter((p) => p.entra);
  const comPreco = lista.map((i) => ({ ...i, total: i.total > 0 ? i.total : (precos[i.id] ?? 0) }));
  const faltaPreco = comPreco.filter((i) => i.total <= 0).length;
  const valores =
    modo === "igual"
      ? dividirIgual(valor, entram.length)
      : modo === "partes"
        ? dividirPorPesos(
            valor,
            entram.map((p) => p.partes),
          )
        : dividirPorItem(
            valor,
            entram.length,
            comPreco.map((i) => ({
              total: i.total,
              quem: (marcas[i.id] ?? []).map((n) => entram.findIndex((p) => p.nome === n)).filter((n) => n >= 0),
            })),
          );
  const devidoDe = (nome: string) => valores[entram.findIndex((p) => p.nome === nome)] ?? 0;

  // Quem pagou: o que foi dito ao finalizar; senão eu (ou a primeira pessoa). Com um pagador, ele pagou tudo.
  const eu = pessoas.find((p) => p.membro_id === (pagadorDoGasto ?? meuMembroId)) ?? pessoas[0];
  const escolhidos = pagadores.filter((n) => pessoas.some((p) => p.nome === n));
  const quemPagou = escolhidos.length ? escolhidos : eu ? [eu.nome] : [];
  const iguais = dividirIgual(valor, quemPagou.length);
  const pagoDe = (nome: string) => {
    const k = quemPagou.indexOf(nome);
    if (k < 0) return 0;
    if (quemPagou.length === 1) return valor;
    return pagos[nome] ?? iguais[k] ?? 0;
  };
  const somaPaga = quemPagou.reduce((s, n) => s + centavos(pagoDe(n)), 0);
  const pagamentoFecha = somaPaga === centavos(valor);

  // Na conta entram quem consome e quem pagou.
  const linhas = pessoas
    .filter((p) => p.entra || quemPagou.includes(p.nome))
    .map((p) => ({ membro_id: p.membro_id, nome: p.nome, devido: devidoDe(p.nome), pago: pagoDe(p.nome) }));
  const pronto = valor > 0 && valores.length > 0 && pagamentoFecha;
  const acertos = pronto
    ? quemDeveAQuem(
        linhas.map((l) => l.devido),
        linhas.map((l) => l.pago),
      ).map((t) => ({ de: linhas[t.de].nome, para: linhas[t.para].nome, valor: t.valor }))
    : [];
  const texto = pronto
    ? textoDaDivisao(
        nomeLista,
        valor,
        entram.map((p) => ({ nome: p.nome, valor: devidoDe(p.nome) })),
        acertos,
        pix,
      )
    : "";

  function adicionar(e: FormEvent) {
    e.preventDefault();
    const nome = limparNome(
      novo,
      pessoas.map((p) => p.nome),
    );
    setNovo("");
    if (nome && pessoas.length < MAX_PARTICIPANTES) {
      setPessoas([...pessoas, { membro_id: null, nome, partes: 1, entra: true }]);
    }
  }

  const mudarPessoa = (nome: string, mudanca: Partial<Pessoa>) =>
    setPessoas(pessoas.map((p) => (p.nome === nome ? { ...p, ...mudanca } : p)));
  const paraGravar = () => entram.map(({ membro_id, nome, partes }) => ({ membro_id, nome, partes }));

  function salvar() {
    setErro(null);
    startTransition(async () => {
      const r = await chamarAction(() =>
        salvarDivisao(listaId, {
          pessoas: paraGravar(),
          lancamentoId,
          rateio: linhas.filter((l) => l.devido > 0 || l.pago > 0),
        }),
      );
      if (r.error) return setErro(r.error);
      avisar("Divisão salva.", undefined, "ok");
    });
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      avisar("Divisão copiada. Cole no grupo.", undefined, "ok");
    } catch {
      avisar("Não foi possível copiar. Os valores estão na tela.");
    }
  }

  async function enviar() {
    if (!texto) return;
    // Antes da compra fechada não há gasto: guarda só quem participa, sem atrasar o compartilhar.
    if (!lancamentoId) void chamarAction(() => salvarDivisao(listaId, { pessoas: paraGravar() }));
    if (!navigator.share) return copiar();
    try {
      await navigator.share({ text: texto });
    } catch (e) {
      // Fechar a folha de compartilhar não é erro; qualquer outra falha cai para copiar.
      if (e instanceof DOMException && e.name === "AbortError") return;
      await copiar();
    }
  }

  return (
    <dialog ref={ref} className="sheet" aria-labelledby={`${idBase}-titulo`}>
      <div className="sheet-head">
        <h2 id={`${idBase}-titulo`}>Dividir · {nomeLista}</h2>
        <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
          <X size={20} aria-hidden />
        </button>
      </div>

      <div className="sheet-list">
        {listaToda && !doFinalizar && (
          <div className="segmento" role="group" aria-label="O que cobrar" style={{ marginBottom: 8 }}>
            <button type="button" aria-pressed={!tudo} onClick={() => cobrar(false)}>
              Só o carrinho
            </button>
            <button type="button" aria-pressed={tudo} onClick={() => cobrar(true)}>
              A lista toda
            </button>
          </div>
        )}
        <div className="form-group">
          <label className="form-label" htmlFor={`${idBase}-valor`}>
            Valor a dividir
          </label>
          <input
            id={`${idBase}-valor`}
            type="text"
            inputMode="numeric"
            className="form-control racha-valor"
            value={dinheiro(valor)}
            onChange={(e) => setValor(digitosParaValor(e.target.value))}
            placeholder="R$ 0,00"
            autoComplete="off"
            readOnly={!!lancamentoId}
          />
          <p className="form-hint">
            {lancamentoId
              ? "É o valor do gasto lançado."
              : doFinalizar
                ? "O valor pago na compra. Pode mudar."
                : semPrecoNaTela > 0
                  ? `${semPrecoNaTela === 1 ? "1 item está" : `${semPrecoNaTela} itens estão`} sem preço e fora deste valor: confira antes de dividir.`
                  : "Vem do carrinho (ou do previsto da lista, para cobrar antes). Pode mudar."}
          </p>
        </div>

        <fieldset className="form-group" style={{ border: 0, padding: 0, margin: "0 0 8px" }}>
          <legend className="form-label">Quem entra · toque para tirar</legend>
          <div className="chips">
            {pessoas.map((p) => (
              <button
                key={p.nome}
                type="button"
                className="chip"
                aria-pressed={p.entra}
                onClick={() => mudarPessoa(p.nome, { entra: !p.entra })}
              >
                {p.entra && <Check size={14} aria-hidden />}
                {p.nome}
              </button>
            ))}
          </div>
        </fieldset>

        <form className="racha-novo" onSubmit={adicionar}>
          <input
            className="form-control"
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
            placeholder="Nome de quem mais participou"
            aria-label="Nome de quem mais participou"
            maxLength={40}
            autoComplete="off"
            enterKeyHint="done"
          />
          <button type="submit" className="compra-add-btn" aria-label="Adicionar pessoa">
            <Plus size={20} aria-hidden />
          </button>
        </form>

        <div className="form-group">
          <span className="form-label">Como dividir</span>
          <div className="segmento" role="group" aria-label="Como dividir">
            {MODOS.map(([m, rotulo]) => (
              <button key={m} type="button" aria-pressed={modo === m} onClick={() => setModo(m)}>
                {rotulo}
              </button>
            ))}
          </div>
        </div>

        {modo === "partes" &&
          entram.map((p) => (
            <div key={p.nome} className="racha-linha">
              <span>{p.nome}</span>
              <div className="compra-passo">
                <button
                  type="button"
                  aria-label={`Menos uma parte para ${p.nome}`}
                  onClick={() => mudarPessoa(p.nome, { partes: Math.max(1, p.partes - 1) })}
                >
                  −
                </button>
                <output>{p.partes}</output>
                <button
                  type="button"
                  aria-label={`Mais uma parte para ${p.nome}`}
                  onClick={() => mudarPessoa(p.nome, { partes: Math.min(20, p.partes + 1) })}
                >
                  +
                </button>
              </div>
            </div>
          ))}

        {modo === "item" &&
          (lista.length === 0 ? (
            <p className="form-hint">Não há itens nesta compra para dividir um a um.</p>
          ) : (
            <>
              <p className="form-hint">Marque quem consumiu cada item. Sem ninguém marcado, é de todos.</p>
              {lista.map((i) => (
                <div key={i.id} className="racha-item">
                  <div className="racha-linha">
                    <span>{i.nome}</span>
                    {i.total > 0 ? (
                      <strong>{fmtBRL(i.total)}</strong>
                    ) : (
                      <input
                        className="form-control"
                        inputMode="numeric"
                        aria-label={`Valor de ${i.nome}`}
                        placeholder="Valor do item"
                        value={dinheiro(precos[i.id] ?? 0)}
                        onChange={(e) => setPrecos({ ...precos, [i.id]: digitosParaValor(e.target.value) })}
                      />
                    )}
                  </div>
                  <div className="chips" role="group" aria-label={`Quem consumiu ${i.nome}`}>
                    {entram.map((p) => (
                      <button
                        key={p.nome}
                        type="button"
                        className="chip"
                        aria-pressed={(marcas[i.id] ?? []).includes(p.nome)}
                        onClick={() => setMarcas({ ...marcas, [i.id]: alternar(marcas[i.id] ?? [], p.nome) })}
                      >
                        {p.nome}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {faltaPreco > 0 && (
                <p className="form-hint">
                  {faltaPreco === 1 ? "Falta o valor de 1 item." : `Falta o valor de ${faltaPreco} itens.`}
                </p>
              )}
            </>
          ))}

        <fieldset className="form-group" style={{ border: 0, padding: 0, margin: "8px 0" }}>
          <legend className="form-label">Quem pagou</legend>
          <div className="chips">
            {pessoas.map((p) => (
              <button
                key={p.nome}
                type="button"
                className="chip"
                aria-pressed={quemPagou.includes(p.nome)}
                aria-label={`${p.nome} pagou`}
                onClick={() => {
                  setPagadores(alternar(quemPagou, p.nome));
                  setPagos({});
                }}
              >
                {quemPagou.includes(p.nome) && <Check size={14} aria-hidden />}
                {p.nome}
              </button>
            ))}
          </div>
          {quemPagou.length > 1 &&
            quemPagou.map((n) => (
              <label key={n} className="racha-linha">
                <span>{n} pagou</span>
                <input
                  className="form-control"
                  inputMode="numeric"
                  value={dinheiro(pagoDe(n))}
                  onChange={(e) => setPagos({ ...pagos, [n]: digitosParaValor(e.target.value) })}
                  placeholder="R$ 0,00"
                />
              </label>
            ))}
          {!pagamentoFecha && valor > 0 && (
            <p className="login-error" role="alert">
              Os pagamentos somam {fmtBRL(somaPaga / 100)}; a conta é {fmtBRL(valor)}.
            </p>
          )}
        </fieldset>

        {pronto ? (
          <div aria-live="polite">
            <ul className="racha-partes">
              {linhas.map((l) => (
                <li key={l.nome}>
                  <span>
                    {l.nome}
                    {l.pago > 0 && <span className="compra-sub">pagou {fmtBRL(l.pago)}</span>}
                  </span>
                  <strong>{fmtBRL(l.devido)}</strong>
                </li>
              ))}
            </ul>
            {acertos.length > 0 && (
              <>
                <p className="form-label">Acerto</p>
                <ul className="racha-partes">
                  {acertos.map((a) => (
                    <li key={`${a.de}-${a.para}`}>
                      <span>
                        {a.de} passa para {a.para}
                      </span>
                      <strong>{fmtBRL(a.valor)}</strong>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        ) : (
          <p className="form-hint">
            {valor <= 0
              ? "Digite o valor a dividir."
              : entram.length === 0
                ? "Marque quem entra na conta."
                : "Complete o que falta acima."}
          </p>
        )}

        <div className="form-group">
          <label className="form-label" htmlFor={`${idBase}-pix`}>
            Sua chave Pix <span>(opcional, vai no texto)</span>
          </label>
          <input
            id={`${idBase}-pix`}
            className="form-control"
            value={pix}
            maxLength={80}
            autoComplete="off"
            onChange={(e) => {
              setPix(e.target.value);
              try {
                localStorage.setItem(CHAVE_PIX, e.target.value);
              } catch {
                // sem armazenamento: vale só agora
              }
            }}
          />
          <p className="form-hint">
            {lancamentoId
              ? "Salvar guarda a divisão junto do gasto. Não muda a Divisão da casa."
              : "A divisão fica gravada quando você finalizar a compra."}
          </p>
        </div>
        {erro && (
          <p className="login-error" role="alert">
            {erro}
          </p>
        )}
      </div>

      {lancamentoId && (
        <button type="button" className="btn-submit" style={{ marginTop: 0 }} onClick={salvar} disabled={!pronto || pending}>
          {pending ? "Salvando…" : "Salvar divisão"}
        </button>
      )}
      <button
        type="button"
        className={lancamentoId ? "row-action-btn" : "btn-submit racha-enviar"}
        style={lancamentoId ? { width: "100%", justifyContent: "center" } : undefined}
        onClick={enviar}
        disabled={!texto}
      >
        <Send size={18} aria-hidden /> Enviar a divisão
      </button>
    </dialog>
  );
}
