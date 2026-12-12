"use client";

import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { limparNomeDePessoa, type Participante, type TipoDeLista } from "@/lib/listas";
import { digitosParaValor, formatarCentavosBRL } from "@/lib/moeda";

export interface Membro {
  id: string;
  nome: string;
}

export interface DadosIniciais {
  tipo: TipoDeLista;
  data_evento: string | null;
  orcamento: number | null;
  participantes: Participante[];
}

export const LISTA_SIMPLES: DadosIniciais = { tipo: "rotina", data_evento: null, orcamento: null, participantes: [] };

// Tipo, data, orçamento e quem participa. Vale para "Nova lista" e para as opções de uma lista. Os valores vão em
// campos escondidos: quem envia é o formulário de fora. `configura` = quem criou a lista (tipo, data e orçamento).
export function CamposDaLista({
  membros,
  inicial,
  idBase,
  configura = true,
}: {
  membros: Membro[];
  inicial: DadosIniciais;
  idBase: string;
  configura?: boolean;
}) {
  const [tipo, setTipo] = useState<TipoDeLista>(inicial.tipo);
  const [data, setData] = useState(inicial.data_evento ?? "");
  const [orcamento, setOrcamento] = useState(Number(inicial.orcamento ?? 0));
  const [marcados, setMarcados] = useState<string[]>(inicial.participantes.flatMap((p) => (p.membro_id ? [p.membro_id] : [])));
  const [deFora, setDeFora] = useState<string[]>(inicial.participantes.filter((p) => !p.membro_id).map((p) => p.nome));
  const [novo, setNovo] = useState("");

  function mudarTipo(t: TipoDeLista) {
    setTipo(t);
    // Num evento, o normal é a casa toda participar; a pessoa desmarca quem não vai.
    if (t === "evento" && marcados.length === 0 && deFora.length === 0) setMarcados(membros.map((m) => m.id));
  }

  function incluir() {
    const nome = limparNomeDePessoa(novo);
    setNovo("");
    const igual = (n: string) => n.toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR");
    if (!nome || deFora.some(igual) || membros.some((m) => igual(m.nome))) return;
    setDeFora([...deFora, nome]);
  }

  const pessoas = marcados.length + deFora.length;

  return (
    <>
      {configura && (
        <div className="form-group">
          <span className="form-label">Tipo</span>
          <input type="hidden" name="tipo" value={tipo} />
          <div className="segmento" role="group" aria-label="Tipo de lista">
            <button type="button" aria-pressed={tipo === "rotina"} onClick={() => mudarTipo("rotina")}>
              Rotina
            </button>
            <button type="button" aria-pressed={tipo === "evento"} onClick={() => mudarTipo("evento")}>
              Evento
            </button>
          </div>
        </div>
      )}
      {configura && tipo === "evento" && (
        <div className="form-group">
          <label className="form-label" htmlFor={`${idBase}-data`}>
            Data <span>(opcional)</span>
          </label>
          <input
            id={`${idBase}-data`}
            type="date"
            name="data_evento"
            className="form-control"
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
        </div>
      )}

      <details className="compra-mais-da-lista" open={tipo === "evento" || pessoas > 0 || orcamento > 0}>
        <summary>Participantes{configura ? " e orçamento" : ""} (opcional)</summary>
        <fieldset className="form-group" style={{ border: 0, padding: 0, margin: "0 0 8px" }}>
          <legend className="form-label">Quem participa</legend>
          <div className="chips">
            {membros.map((m) => {
              const entra = marcados.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  className="chip"
                  aria-pressed={entra}
                  onClick={() => setMarcados(entra ? marcados.filter((x) => x !== m.id) : [...marcados, m.id])}
                >
                  {entra && <Check size={14} aria-hidden />}
                  {m.nome}
                </button>
              );
            })}
            {deFora.map((n) => (
              <button
                key={n}
                type="button"
                className="chip"
                aria-pressed
                aria-label={`Tirar ${n}`}
                onClick={() => setDeFora(deFora.filter((x) => x !== n))}
              >
                <Check size={14} aria-hidden />
                {n}
              </button>
            ))}
          </div>
          {marcados.map((id) => (
            <input key={id} type="hidden" name="p_membro" value={id} />
          ))}
          {deFora.map((n) => (
            <input key={n} type="hidden" name="p_nome" value={n} />
          ))}
          <div className="racha-novo" style={{ marginTop: 8 }}>
            <input
              className="form-control"
              value={novo}
              onChange={(e) => setNovo(e.target.value)}
              // Enter aqui inclui a pessoa; não envia a lista.
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                incluir();
              }}
              placeholder="Nome de quem é de fora"
              aria-label="Nome de quem é de fora"
              maxLength={40}
              autoComplete="off"
              enterKeyHint="done"
            />
            <button type="button" className="compra-add-btn" aria-label="Adicionar pessoa" onClick={incluir}>
              <Plus size={20} aria-hidden />
            </button>
          </div>
          <p className="form-hint">Participar divide a conta. Quem vê a lista é escolhido à parte.</p>
        </fieldset>
        {configura && (
          <div className="form-group">
            <label className="form-label" htmlFor={`${idBase}-orcamento`}>
              Orçamento desta lista <span>(opcional)</span>
            </label>
            <input type="hidden" name="orcamento" value={orcamento > 0 ? orcamento.toFixed(2) : ""} />
            <input
              id={`${idBase}-orcamento`}
              className="form-control"
              inputMode="numeric"
              autoComplete="off"
              placeholder="R$ 0,00"
              value={orcamento > 0 ? `R$ ${formatarCentavosBRL(orcamento)}` : ""}
              onChange={(e) => setOrcamento(digitosParaValor(e.target.value))}
            />
          </div>
        )}
      </details>
    </>
  );
}
