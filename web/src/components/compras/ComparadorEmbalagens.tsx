"use client";

import { useRef, useState } from "react";
import { Scale, X } from "lucide-react";
import { BASE_DO_EIXO, compararEmbalagens, lerNumero, UNIDADES, type CustoNormalizado, type Embalagem, type UnidadeEmbalagem } from "@/lib/embalagem";
import { fmtBRL } from "@/lib/format";

interface Campos {
  tamanho: string;
  unidade: UnidadeEmbalagem;
  preco: string;
}

const VAZIO: Campos = { tamanho: "", unidade: "g", preco: "" };

function embalagem(c: Campos): Embalagem {
  return { preco: lerNumero(c.preco) ?? NaN, tamanho: lerNumero(c.tamanho) ?? NaN, unidade: c.unidade };
}

const pct = (n: number) => `${Number(n.toFixed(1)).toString().replace(".", ",")}%`;
const rotulo = (c: Campos) => `${c.tamanho.trim()} ${c.unidade}`;
const custo = (c: CustoNormalizado) => `${fmtBRL(c.valor)} / ${BASE_DO_EIXO[c.eixo]}`;

// Duas embalagens (do mesmo produto ou de parecidos): qual custa menos por 100 g, 100 ml ou unidade. Abre numa gaveta
// por cima da lista, de qualquer altura, sem sair da tela. Nada é gravado: é uma conta de bancada para a gôndola.
export function ComparadorEmbalagens() {
  const ref = useRef<HTMLDialogElement>(null);
  const primeiro = useRef<HTMLInputElement>(null);
  const [a, setA] = useState<Campos>(VAZIO);
  const [b, setB] = useState<Campos>(VAZIO);
  // A unidade da B acompanha a da A até a pessoa mexer na B (g com kg, por exemplo).
  const [bManual, setBManual] = useState(false);
  const r = compararEmbalagens(embalagem(a), embalagem(b));

  function abrir() {
    ref.current?.showModal();
    primeiro.current?.focus();
  }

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
      </fieldset>
    );
  }

  return (
    <>
      <div className="compra-comparar-fixo">
        <button type="button" className="chip compra-comparar-btn" onClick={abrir}>
          <Scale size={16} aria-hidden /> Comparar
        </button>
      </div>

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
        {linha("B", b, setB)}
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
              {r.tipo === "vence" && (
                <p style={{ fontWeight: 700, margin: 0 }}>
                  Mais vantajosa: {r.vencedor.toUpperCase()} ({rotulo(r.vencedor === "a" ? a : b)}) · {pct(r.economiaPct)} mais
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
        <button type="button" className="row-action-btn" style={{ width: "100%" }} onClick={limpar}>
          Limpar e comparar outro
        </button>
      </dialog>
    </>
  );
}
