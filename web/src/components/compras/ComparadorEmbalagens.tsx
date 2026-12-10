"use client";

import { useEffect, useRef, useState } from "react";
import { Scale, X } from "lucide-react";
import {
  BASE_DO_EIXO,
  compararEmbalagens,
  EVENTO_COMPARAR,
  fmtPct,
  lerNumero,
  lerPacote,
  UNIDADES,
  type CustoNormalizado,
  type DetalheComparar,
  type Embalagem,
  type UnidadeEmbalagem,
} from "@/lib/embalagem";
import { fmtBRL } from "@/lib/format";

interface Campos {
  tamanho: string;
  unidade: UnidadeEmbalagem;
  preco: string;
  pacote: string; // unidades no pacote; vazio = 1
}

const VAZIO: Campos = { tamanho: "", unidade: "g", preco: "", pacote: "" };

function embalagem(c: Campos): Embalagem {
  return {
    preco: lerNumero(c.preco) ?? NaN,
    tamanho: lerNumero(c.tamanho) ?? NaN,
    unidade: c.unidade,
    pacote: lerPacote(c.pacote) ?? NaN, // inválido: a conta não sai
  };
}

const rotulo = (c: Campos) => {
  const n = lerPacote(c.pacote) ?? 1;
  return `${n > 1 ? `${n} × ` : ""}${c.tamanho.trim()} ${c.unidade}`;
};
const custo = (c: CustoNormalizado) => `${fmtBRL(c.valor)} / ${BASE_DO_EIXO[c.eixo]}`;

// O botão fica dentro de "Opções desta lista"; a gaveta fica fora dele, porque um <dialog> dentro de um <details>
// fechado não aparece (e a folha do bipe também a abre).
export function BotaoComparar() {
  return (
    <button type="button" className="row-action-btn" onClick={() => window.dispatchEvent(new CustomEvent(EVENTO_COMPARAR))}>
      <Scale size={16} aria-hidden /> Comparar embalagens
    </button>
  );
}

// Duas embalagens (do mesmo produto ou de parecidos): qual custa menos por 100 g, 100 ml ou unidade. Abre numa gaveta
// por cima da lista, de qualquer altura, sem sair da tela. Nada é gravado: é uma conta de bancada para a gôndola.
export function ComparadorEmbalagens() {
  const ref = useRef<HTMLDialogElement>(null);
  const primeiro = useRef<HTMLInputElement>(null);
  const tamanhoB = useRef<HTMLInputElement>(null);
  const [a, setA] = useState<Campos>(VAZIO);
  const [b, setB] = useState<Campos>(VAZIO);
  // A unidade da B acompanha a da A até a pessoa mexer na B (g com kg, por exemplo).
  const [bManual, setBManual] = useState(false);
  const r = compararEmbalagens(embalagem(a), embalagem(b));

  // Abre pelo botão das opções da lista (sem detalhe) ou pela folha do bipe: aí a embalagem do produto bipado entra como A e o foco vai para o tamanho da B. Só preenche a A
  // se a gaveta estiver vazia: o que a pessoa já digitou não é sobrescrito.
  const estaVazia = useRef(true);
  const bManualRef = useRef(false);
  useEffect(() => {
    estaVazia.current = !a.tamanho.trim() && !a.preco.trim();
    bManualRef.current = bManual;
  });
  useEffect(() => {
    const aoPedir = (ev: Event) => {
      const d = (ev as CustomEvent<DetalheComparar>).detail;
      if (d && estaVazia.current) {
        setA({ tamanho: d.tamanho, unidade: d.unidade, preco: d.preco, pacote: d.pacote });
        setB((atual) => (bManualRef.current ? atual : { ...atual, unidade: d.unidade }));
      }
      ref.current?.showModal();
      setTimeout(() => (estaVazia.current ? primeiro : tamanhoB).current?.focus(), 0);
    };
    window.addEventListener(EVENTO_COMPARAR, aoPedir);
    return () => window.removeEventListener(EVENTO_COMPARAR, aoPedir);
  }, []);

  function limpar() {
    setA(VAZIO);
    setB(VAZIO);
    setBManual(false);
    primeiro.current?.focus();
  }

  function mudarA(c: Campos) {
    setA(c);
    if (!bManual && c.unidade !== b.unidade) setB((atual) => ({ ...atual, unidade: c.unidade }));
  }

  function linha(nome: string, c: Campos, set: (c: Campos) => void, refTamanho?: React.Ref<HTMLInputElement>) {
    return (
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="form-label">Embalagem {nome}</legend>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            ref={refTamanho}
            className="form-control"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Tamanho"
            aria-label={`Tamanho da embalagem ${nome}`}
            value={c.tamanho}
            onChange={(e) => set({ ...c, tamanho: e.target.value })}
            style={{ flex: 1, minWidth: 0 }}
          />
          <select
            className="form-control"
            aria-label={`Unidade da embalagem ${nome}`}
            value={c.unidade}
            onChange={(e) => {
              if (nome === "B") setBManual(true);
              set({ ...c, unidade: e.target.value as UnidadeEmbalagem });
            }}
            style={{ width: 84 }}
          >
            {UNIDADES.map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </select>
          <input
            className="form-control"
            inputMode="decimal"
            autoComplete="off"
            placeholder="Preço R$"
            aria-label={`Preço da embalagem ${nome} em reais`}
            value={c.preco}
            onChange={(e) => set({ ...c, preco: e.target.value })}
            style={{ flex: 1, minWidth: 0 }}
          />
        </div>
        <input
          className="form-control"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Unidades no pacote (ex.: 12 rolos)"
          aria-label={`Unidades no pacote da embalagem ${nome}`}
          aria-invalid={lerPacote(c.pacote) === null}
          value={c.pacote}
          onChange={(e) => set({ ...c, pacote: e.target.value })}
          style={{ marginTop: 8 }}
        />
      </fieldset>
    );
  }

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="comparador-titulo"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) ref.current?.close();
      }}
    >
      <div className="sheet-head">
        <h2 id="comparador-titulo">Comparar embalagens</h2>
        <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
          <X size={20} aria-hidden />
        </button>
      </div>
      {linha("A", a, mudarA, primeiro)}
      {linha("B", b, setB, tamanhoB)}
      <div aria-live="polite" className="compra-comparar-resultado">
        {!r && <p className="form-hint">Preencha tamanho e preço das duas para comparar.</p>}
        {r?.tipo === "incomparavel" && (
          <p className="form-hint">Não dá para comparar: uma é peso, outra é volume ou unidade.</p>
        )}
        {r && r.tipo !== "incomparavel" && (
          <>
            <p style={{ margin: "0 0 4px" }}>
              A: <strong>{custo(r.a)}</strong> · B: <strong>{custo(r.b)}</strong>
            </p>
            {r.tipo === "empate" && <p style={{ fontWeight: 700, margin: 0 }}>Praticamente o mesmo custo.</p>}
            {r.tipo === "vence" && r.pequena && (
              <p style={{ fontWeight: 700, margin: 0 }}>
                Diferença pequena ({fmtPct(r.economiaPct)}): decida pela marca e pela qualidade.
                <span style={{ display: "block", fontWeight: 400 }}>
                  Pelo custo, {r.vencedor.toUpperCase()} ({rotulo(r.vencedor === "a" ? a : b)}) sai um pouco mais em conta.
                </span>
              </p>
            )}
            {r.tipo === "vence" && !r.pequena && (
              <p style={{ fontWeight: 700, margin: 0 }}>
                Mais vantajosa: {r.vencedor.toUpperCase()} ({rotulo(r.vencedor === "a" ? a : b)}) · {fmtPct(r.economiaPct)} mais
                barata
                <span style={{ display: "block", fontWeight: 400 }}>
                  A {r.vencedor === "a" ? "B" : "A"} ({rotulo(r.vencedor === "a" ? b : a)}) custaria {fmtBRL(r.equivalente)} no
                  preço da {r.vencedor.toUpperCase()}: {fmtBRL(r.economiaReais)} a menos.
                </span>
              </p>
            )}
          </>
        )}
      </div>
      <p className="form-hint" style={{ margin: 0 }}>
        Compara só o custo por quantidade, com o preço da embalagem inteira. Confira marca, folhas e concentração.
      </p>
      <button type="button" className="row-action-btn" style={{ width: "100%" }} onClick={limpar}>
        Limpar e comparar outro
      </button>
    </dialog>
  );
}
