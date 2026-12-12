"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { aplicarEmbalagem } from "@/app/(app)/compras/actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import {
  BASE_DO_EIXO,
  compararVarias,
  embalagemParaGuardar,
  EVENTO_COMPARAR,
  fmtCusto,
  fmtPct,
  lerNumero,
  lerPacote,
  medidaLegivel,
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

const LETRAS = "ABCDEF";

export interface ItemParaAplicar {
  id: string;
  nome: string;
}

// Duas ou mais embalagens (do mesmo produto ou de parecidos): qual custa menos por 100 g, 100 ml, metro ou unidade.
// Abre numa gaveta por cima da lista. A conta não grava nada; "Usar esta" leva o preço e o tamanho ao item.
export function ComparadorEmbalagens({ itens }: { itens: ItemParaAplicar[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [opcoes, setOpcoes] = useState<Campos[]>([VAZIO, VAZIO]);
  // A unidade das outras acompanha a da A até a pessoa mexer numa delas (g com kg, por exemplo).
  const [unidadeManual, setUnidadeManual] = useState(false);
  const [levar, setLevar] = useState(1);
  const [alvo, setAlvo] = useState("");
  const [pending, startTransition] = useTransition();
  const r = compararVarias(opcoes.map(embalagem), levar);
  // Só quando a ficha de um item abriu a gaveta: devolve o preço escolhido para ela.
  const [usarNaFicha, setUsarNaFicha] = useState<DetalheComparar["aoUsar"] | null>(null);
  const tamanhos = useRef<(HTMLInputElement | null)[]>([]);

  // Abre pela barra da compra (sem detalhe), pela folha do bipe (a embalagem bipada entra como A, só se a gaveta
  // estiver vazia) ou pela ficha do item (zera tudo e usa só o item atual).
  const estaVazia = useRef(true);
  const manualRef = useRef(false);
  useEffect(() => {
    estaVazia.current = !opcoes[0].tamanho.trim() && !opcoes[0].preco.trim();
    manualRef.current = unidadeManual;
  });
  useEffect(() => {
    const aoPedir = (ev: Event) => {
      const d = (ev as CustomEvent<DetalheComparar | null>).detail;
      const nova = d && (d.zerar || estaVazia.current);
      if (nova) {
        const primeira = { tamanho: d.tamanho, unidade: d.unidade, preco: d.preco, pacote: d.pacote, doItem: d.zerar };
        setOpcoes((atuais) =>
          d.zerar
            ? [primeira, { ...VAZIO, unidade: d.unidade }]
            : [primeira, ...atuais.slice(1).map((c) => (manualRef.current ? c : { ...c, unidade: d.unidade }))],
        );
        if (d.zerar) {
          setUnidadeManual(false);
          setLevar(1);
        }
      }
      setUsarNaFicha(() => d?.aoUsar ?? null);
      ref.current?.showModal();
      const vaga = nova ? (d.tamanho ? 1 : 0) : estaVazia.current ? 0 : 1;
      setTimeout(() => tamanhos.current[vaga]?.focus(), 0);
    };
    window.addEventListener(EVENTO_COMPARAR, aoPedir);
    return () => window.removeEventListener(EVENTO_COMPARAR, aoPedir);
  }, []);

  function limpar() {
    setOpcoes([VAZIO, VAZIO]);
    setUnidadeManual(false);
    setLevar(1);
    setAlvo("");
    tamanhos.current[0]?.focus();
  }

  // O que veio de um item não fica para o próximo.
  function aoFechar() {
    if (!usarNaFicha) return;
    limpar();
    setUsarNaFicha(null);
  }

  function mudar(i: number, c: Campos) {
    const unidadeMudou = c.unidade !== opcoes[i].unidade;
    if (unidadeMudou && i > 0) setUnidadeManual(true);
    setOpcoes(
      opcoes.map((o, j) => (j === i ? c : i === 0 && unidadeMudou && !unidadeManual ? { ...o, unidade: c.unidade } : o)),
    );
  }

  function usar(c: Campos, botao: HTMLElement) {
    const e = embalagem(c);
    const preco = Math.round(e.preco * 100) / 100;
    const nova = embalagemParaGuardar(e);
    if (usarNaFicha) {
      usarNaFicha({ preco, embalagem: nova, doItem: !!c.doItem });
      botao.closest("dialog")?.close();
      return;
    }
    const dados = new FormData();
    dados.set("preco", preco.toFixed(2));
    dados.set("levar", String(levar));
    if (nova) {
      dados.set("tam", String(nova.tamanho));
      dados.set("un", nova.unidade);
      dados.set("pct", String(nova.pacote));
    }
    const item = itens.find((i) => i.id === alvo);
    if (!item) return;
    startTransition(async () => {
      const { error } = await chamarAction(() => aplicarEmbalagem(item.id, dados));
      if (error) return avisar(error);
      ref.current?.close();
      avisar(`${item.nome}: ${fmtBRL(preco)} aplicado.`, undefined, "ok");
    });
  }

  function linha(i: number, c: Campos) {
    const nome = LETRAS[i];
    const set = (novo: Campos) => mudar(i, novo);
    const venceu = r.tipo === "vence" && r.melhor === i;
    const custoDela = r.tipo === "vence" || r.tipo === "empate" ? r.custos[i] : null;
    return (
      <fieldset key={i} className={`compra-opcao${venceu ? " venceu" : ""}`}>
        <legend className="form-label">
          Embalagem {nome}
          {custoDela && <span> · {custo(custoDela)}</span>}
          {venceu && <strong> · mais barata</strong>}
        </legend>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            ref={(el) => {
              tamanhos.current[i] = el;
            }}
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
            onChange={(e) => set({ ...c, unidade: e.target.value as UnidadeComparar })}
            style={{ width: 84 }}
          >
            {UNIDADES_COMPARAR.map((u) => (
              <option key={u} value={u}>
                {u === "un" ? "un / rolos" : u}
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
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <input
            className="form-control"
            inputMode="numeric"
            autoComplete="off"
            placeholder="Unidades no pacote (ex.: 12 rolos)"
            aria-label={`Unidades no pacote da embalagem ${nome}`}
            aria-invalid={lerPacote(c.pacote) === null}
            value={c.pacote}
            onChange={(e) => set({ ...c, pacote: e.target.value })}
            style={{ flex: 1, minWidth: 0 }}
          />
          {opcoes.length > 2 && (
            <button type="button" className="compra-opcoes" aria-label={`Tirar a embalagem ${nome}`} onClick={() => setOpcoes(opcoes.filter((_, j) => j !== i))}>
              <Trash2 size={18} aria-hidden />
            </button>
          )}
        </div>
      </fieldset>
    );
  }

  // Com vencedora clara, só ela; em empate ou diferença pequena, a pessoa escolhe qual.
  const escolhas =
    r.tipo === "vence" && !r.pequena
      ? [r.melhor]
      : r.tipo === "vence" || r.tipo === "empate"
        ? opcoes.flatMap((_, i) => (r.custos[i] ? [i] : []))
        : [];
  const podeAplicar = !!usarNaFicha || itens.length > 0;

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
      <div className="sheet-list">
        {opcoes.map((c, i) => linha(i, c))}
        {opcoes.length < LETRAS.length && (
          <button
            type="button"
            className="row-action-btn compra-comparar-abrir"
            onClick={() => setOpcoes([...opcoes, { ...VAZIO, unidade: opcoes[0].unidade }])}
          >
            <Plus size={16} aria-hidden /> Outra embalagem
          </button>
        )}
        <div className="compra-levar">
          <span className="form-label">Vou levar (pacotes)</span>
          <div className="compra-passo">
            <button type="button" aria-label="Levar um a menos" onClick={() => setLevar(Math.max(1, levar - 1))}>
              −
            </button>
            <output aria-live="polite">{levar}</output>
            <button type="button" aria-label="Levar um a mais" onClick={() => setLevar(Math.min(99, levar + 1))}>
              +
            </button>
          </div>
        </div>
        <div aria-live="polite" className="compra-comparar-resultado">
          {r.tipo === "incompleto" && <p className="form-hint">Preencha tamanho e preço de pelo menos duas.</p>}
          {r.tipo === "incomparavel" && (
            <p className="form-hint">
              Não dá para comparar medidas de tipos diferentes (peso, volume, unidades…). Use o mesmo tipo em todas.
            </p>
          )}
          {r.tipo === "empate" && <p style={{ fontWeight: 700, margin: 0 }}>Praticamente o mesmo custo.</p>}
          {r.tipo === "vence" && (
            <p style={{ fontWeight: 700, margin: 0 }}>
              {r.pequena
                ? `Diferença pequena (${fmtPct(r.economiaPct)}): decida pela marca e pela qualidade.`
                : `${LETRAS[r.melhor]} (${rotulo(opcoes[r.melhor])}) é ${fmtPct(r.economiaPct)} mais barata que ${LETRAS[r.segunda]}.`}
              <span style={{ display: "block", fontWeight: 400 }}>
                Em{" "}
                {medidaLegivel(
                  (lerNumero(opcoes[r.melhor].tamanho) ?? 0) * (lerPacote(opcoes[r.melhor].pacote) ?? 1) * levar,
                  opcoes[r.melhor].unidade,
                ) + ","}{" "}
                a {LETRAS[r.melhor]} economiza {fmtBRL(r.economiaReais)}.
              </span>
            </p>
          )}
        </div>
        {escolhas.length > 0 && podeAplicar && (
          <>
            {!usarNaFicha && (
              <div className="form-group">
                <label className="form-label" htmlFor="comparador-item">
                  Aplicar ao item
                </label>
                <select id="comparador-item" className="form-control" value={alvo} onChange={(e) => setAlvo(e.target.value)}>
                  <option value="">Escolha o item da lista</option>
                  {itens.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {escolhas.map((i) => (
              <button
                key={i}
                type="button"
                className="btn-submit"
                style={{ marginTop: 0, marginBottom: 8 }}
                disabled={pending || (!usarNaFicha && !alvo)}
                onClick={(ev) => usar(opcoes[i], ev.currentTarget)}
              >
                Usar esta: {LETRAS[i]} ({fmtBRL(embalagem(opcoes[i]).preco)})
              </button>
            ))}
          </>
        )}
        <p className="form-hint">Compara só o custo por quantidade, com o preço da embalagem inteira.</p>
        <button type="button" className="row-action-btn" style={{ width: "100%" }} onClick={limpar}>
          Limpar e comparar outro
        </button>
      </div>
    </dialog>
  );
}
