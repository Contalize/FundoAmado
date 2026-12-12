"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Check, Plus, Send, Users, X } from "lucide-react";
import { avisar } from "@/lib/avisos";
import { fmtBRL } from "@/lib/format";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";
import { dividirIgual, EVENTO_DIVIDIR, limparNome, textoDaDivisao } from "@/lib/racha";

interface Pessoa {
  nome: string;
  entra: boolean;
}

// Quem entra na divisão fica lembrado por lista, só neste aparelho (quem divide é quem pagou). Não vai ao servidor:
// a divisão é uma conta, não um lançamento.
const chave = (listaId: string) => `fundo:racha:${listaId}`;

function lerPessoas(listaId: string, familia: string[]): Pessoa[] {
  let salvas: Pessoa[] = [];
  try {
    const bruto = JSON.parse(localStorage.getItem(chave(listaId)) ?? "[]");
    if (Array.isArray(bruto))
      salvas = bruto
        .filter((p): p is Pessoa => typeof p?.nome === "string" && typeof p?.entra === "boolean")
        .slice(0, 50);
  } catch {
    // sem armazenamento ou dado estragado: começa só com a família
  }
  const faltam = [...new Set(familia)].filter((n) => !salvas.some((p) => p.nome === n)).map((nome) => ({ nome, entra: true }));
  return [...faltam, ...salvas];
}

function gravarPessoas(listaId: string, pessoas: Pessoa[]) {
  try {
    localStorage.setItem(chave(listaId), JSON.stringify(pessoas));
  } catch {
    // sem armazenamento: vale só agora
  }
}

export function BotaoDividir() {
  return (
    <button
      type="button"
      className="row-action-btn"
      onClick={() => window.dispatchEvent(new CustomEvent(EVENTO_DIVIDIR))}
    >
      <Users size={16} aria-hidden /> Dividir a conta
    </button>
  );
}

interface Props {
  listaId: string;
  nomeLista: string;
  // Carrinho, se já tem algo nele; senão o previsto da lista (dá para cobrar antes de comprar).
  valorSugerido: number;
  // Itens do carrinho (ou da lista) sem preço: o sugerido fica abaixo do real, e a folha avisa.
  semPreco: number;
  familia: string[];
}

// Divide em partes iguais entre quem participou: a família já vem marcada, nomes de fora entram uma vez e ficam
// lembrados; tocar no nome tira da conta. As partes fecham nos centavos. "Enviar" usa o compartilhar do celular.
export function DividirConta({ listaId, nomeLista, valorSugerido, semPreco, familia }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const idBase = useId();
  const [valor, setValor] = useState(0);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [novo, setNovo] = useState("");
  const [doFinalizar, setDoFinalizar] = useState(false);

  // A família chega como texto para o efeito não reassinar a cada renderização.
  const familiaTexto = familia.join("\n");
  useEffect(() => {
    // A folha do Finalizar manda o valor pago (o carrinho já esvaziou); os outros botões usam o sugerido.
    const abrir = (e: Event) => {
      const doEvento = (e as CustomEvent<{ valor?: number } | null>).detail?.valor;
      setValor(Math.round((doEvento ?? valorSugerido) * 100) / 100);
      setDoFinalizar(doEvento != null);
      setPessoas(lerPessoas(listaId, familiaTexto ? familiaTexto.split("\n") : []));
      setNovo("");
      ref.current?.showModal();
    };
    window.addEventListener(EVENTO_DIVIDIR, abrir);
    return () => window.removeEventListener(EVENTO_DIVIDIR, abrir);
  }, [listaId, valorSugerido, familiaTexto]);

  function mudar(lista: Pessoa[]) {
    setPessoas(lista);
    gravarPessoas(listaId, lista);
  }

  function adicionar(e: FormEvent) {
    e.preventDefault();
    const nome = limparNome(novo, pessoas.map((p) => p.nome));
    if (!nome) {
      setNovo("");
      return;
    }
    mudar([...pessoas, { nome, entra: true }]);
    setNovo("");
  }

  const entram = pessoas.filter((p) => p.entra);
  const valores = dividirIgual(valor, entram.length);
  const partes = entram.map((p, i) => ({ nome: p.nome, valor: valores[i] ?? 0 }));
  const texto = textoDaDivisao(nomeLista, valor, partes);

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
        <div className="form-group">
          <label className="form-label" htmlFor={`${idBase}-valor`}>
            Valor a dividir
          </label>
          <input
            id={`${idBase}-valor`}
            type="text"
            inputMode="numeric"
            className="form-control racha-valor"
            value={valor > 0 ? `R$ ${formatarCentavosBRL(valor)}` : ""}
            onChange={(e) => setValor(digitosParaValor(e.target.value))}
            placeholder="R$ 0,00"
            autoComplete="off"
          />
          <p className="form-hint">
            {doFinalizar
              ? "O valor pago na compra. Pode mudar."
              : semPreco > 0
                ? `${semPreco === 1 ? "1 item está" : `${semPreco} itens estão`} sem preço e fora deste valor: confira antes de dividir.`
                : "Vem do carrinho (ou do previsto da lista, para cobrar antes). Pode mudar."}
          </p>
        </div>

        <fieldset className="form-group" style={{ border: 0, padding: 0, margin: "0 0 8px" }}>
          <legend className="form-label">Quem entra · toque para tirar</legend>
          <div className="chips">
            {pessoas.map((p, i) => (
              <button
                key={p.nome}
                type="button"
                className="chip"
                aria-pressed={p.entra}
                onClick={() => mudar(pessoas.map((x, j) => (j === i ? { ...x, entra: !x.entra } : x)))}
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

        {partes.length > 0 && valor > 0 ? (
          <ul className="racha-partes" aria-live="polite">
            {partes.map((p) => (
              <li key={p.nome}>
                <span>{p.nome}</span>
                <strong>{fmtBRL(p.valor)}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="form-hint">{valor > 0 ? "Marque quem entra na conta." : "Digite o valor a dividir."}</p>
        )}
      </div>

      <button type="button" className="btn-submit racha-enviar" onClick={enviar} disabled={!texto || valor <= 0}>
        <Send size={18} aria-hidden /> Enviar a divisão
      </button>
    </dialog>
  );
}
