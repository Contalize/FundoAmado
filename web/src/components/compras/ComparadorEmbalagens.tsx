"use client";

import { useEffect, useRef, useState } from "react";
import { Scale, X } from "lucide-react";
import {
  BASE_DO_EIXO,
  compararEmbalagens,
  embalagemParaGuardar,
  EVENTO_COMPARAR,
  fmtCusto,
  fmtPct,
  lerNumero,
  lerPacote,
  NOME_DO_EIXO,
  UNIDADES_COMPARAR,
  type CustoNormalizado,
  type DetalheComparar,
  type Embalagem,
  type UnidadeComparar,
} from "@/lib/embalagem";
import { fmtBRL } from "@/lib/format";

interface Campos {
  tamanho: string;
  unidade: UnidadeComparar;
  preco: string;
  pacote: string; // unidades no pacote; vazio = 1
  doItem?: boolean; // a embalagem que veio da ficha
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
const custo = (c: CustoNormalizado) => `${fmtCusto(c.valor)} / ${BASE_DO_EIXO[c.eixo]}`;

// O botão fica à vista, abaixo de "Adicionar"; a gaveta fica fora, porque a folha do bipe e a ficha do item também a abrem.
export function BotaoComparar() {
  return (
    <button
      type="button"
      className="row-action-btn compra-comparar-abrir"
      onClick={() => window.dispatchEvent(new CustomEvent(EVENTO_COMPARAR))}
    >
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
  // Só quando a ficha de um item abriu a gaveta: devolve o preço escolhido para ela.
  const [usarNaFicha, setUsarNaFicha] = useState<DetalheComparar["aoUsar"] | null>(null);

  // Abre pelo botão da tela (sem detalhe), pela folha do bipe (a embalagem bipada entra como A, só se a gaveta estiver
  // vazia: o que a pessoa já digitou não é sobrescrito) ou pela ficha do item (zera tudo e usa só o item atual).
  const estaVazia = useRef(true);
  const bManualRef = useRef(false);
  useEffect(() => {
    estaVazia.current = !a.tamanho.trim() && !a.preco.trim();
    bManualRef.current = bManual;
  });
  useEffect(() => {
    const aoPedir = (ev: Event) => {
      const d = (ev as CustomEvent<DetalheComparar>).detail;
      const nova = d && (d.zerar || estaVazia.current);
      if (d?.zerar) {
        setB({ ...VAZIO, unidade: d.unidade });
        setBManual(false);
      } else if (nova) {
        setB((atual) => (bManualRef.current ? atual : { ...atual, unidade: d.unidade }));
      }
      if (nova) setA({ tamanho: d.tamanho, unidade: d.unidade, preco: d.preco, pacote: d.pacote, doItem: d.zerar });
      setUsarNaFicha(() => d?.aoUsar ?? null);
      ref.current?.showModal();
      const faltaA = nova ? !d.tamanho : estaVazia.current;
      setTimeout(() => (faltaA ? primeiro : tamanhoB).current?.focus(), 0);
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

  // O que veio de um item não fica para o próximo.
  function aoFechar() {
    if (!usarNaFicha) return;
    setA(VAZIO);
    setB(VAZIO);
    setBManual(false);
    setUsarNaFicha(null);
  }

  function compararVencedora(vencedora: Campos) {
    setA(vencedora);
    setB({ ...VAZIO, unidade: vencedora.unidade });
    setBManual(false);
    tamanhoB.current?.focus();
  }

  function usar(c: Campos, botao: HTMLElement) {
    const e = embalagem(c);
    usarNaFicha?.({ preco: Math.round(e.preco * 100) / 100, embalagem: embalagemParaGuardar(e), doItem: !!c.doItem });
    botao.closest("dialog")?.close();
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
              set({ ...c, unidade: e.target.value as UnidadeComparar });
            }}
            style={{ width: 84 }}
          >
            {UNIDADES_COMPARAR.map((u) => (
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
      onClose={aoFechar}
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
          <p className="form-hint">
            Não dá para comparar {NOME_DO_EIXO[r.a.eixo]} com {NOME_DO_EIXO[r.b.eixo]}. Use o mesmo tipo de medida nas duas.
          </p>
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
      {r && r.tipo !== "incomparavel" && (
        <>
          {/* Com vencedora clara, só ela; em empate ou diferença pequena, a pessoa escolhe. */}
          {usarNaFicha &&
            (r.tipo === "vence" && !r.pequena ? [r.vencedor] : (["a", "b"] as const)).map((lado) => (
              <button key={lado} type="button" className="btn-submit" style={{ marginTop: 0 }} onClick={(ev) => usar(lado === "a" ? a : b, ev.currentTarget)}>
                Usar este preço: {lado.toUpperCase()} ({fmtBRL(embalagem(lado === "a" ? a : b).preco)})
              </button>
            ))}
          {r.tipo === "vence" && (
            <button
              type="button"
              className="row-action-btn compra-comparar-abrir"
              onClick={() => compararVencedora(r.vencedor === "a" ? a : b)}
            >
              Comparar a vencedora com outra
            </button>
          )}
        </>
      )}
      <p className="form-hint" style={{ margin: 0 }}>
        Compara só o custo por quantidade, com o preço da embalagem inteira. Confira marca, folhas e concentração.
      </p>
      <button type="button" className="row-action-btn" style={{ width: "100%" }} onClick={limpar}>
        Limpar e comparar outro
      </button>
    </dialog>
  );
}
