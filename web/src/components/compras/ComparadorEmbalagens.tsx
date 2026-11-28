"use client";

import { useState } from "react";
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

// Duas embalagens do mesmo produto (ou de produtos parecidos): qual custa menos por 100 g, 100 ml ou unidade.
// Nada é gravado: é uma conta de bancada para a hora de escolher na gôndola.
export function ComparadorEmbalagens() {
  const [a, setA] = useState<Campos>(VAZIO);
  const [b, setB] = useState<Campos>(VAZIO);
  const r = compararEmbalagens(embalagem(a), embalagem(b));

  function linha(nome: string, c: Campos, set: (c: Campos) => void) {
    return (
      <fieldset style={{ border: 0, padding: 0, margin: "0 0 12px" }}>
        <legend className="form-label">Embalagem {nome}</legend>
        <div style={{ display: "flex", gap: 8 }}>
          <input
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
            onChange={(e) => set({ ...c, unidade: e.target.value as UnidadeEmbalagem })}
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
    <div>
      {linha("A", a, setA)}
      {linha("B", b, setB)}
      <div aria-live="polite">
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
    </div>
  );
}
