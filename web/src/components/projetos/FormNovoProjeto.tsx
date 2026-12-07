"use client";

import { useRef, useState } from "react";
import { ActionForm } from "@/components/ActionForm";
import { EscopoField } from "@/components/projetos/EscopoField";
import { criarProjeto } from "@/app/(app)/projetos/actions";
import { ANCORA_DO_MODELO, MODELOS, type ModeloProjeto } from "@/lib/modelos";

// Atalho de um toque: preenche nome e ícone e escolhe o modelo, que monta etapas e tarefas contando para trás a
// partir do prazo (por isso o prazo vira obrigatório e ganha o nome do dia que conta). Orçamento fica com quem cria:
// um valor "sugerido" sem base viraria o teto do projeto sem ninguém ter decidido.
const IDS = Object.keys(MODELOS) as ModeloProjeto[];
const ANCORA = ANCORA_DO_MODELO;

export function FormNovoProjeto({ familia }: { familia: string }) {
  // Campos não controlados: o "limpar ao criar" do ActionForm (form.reset) zera tudo, inclusive o que o modelo
  // preencheu; com value controlado o nome do projeto criado ficaria no formulário. O modelo é estado (muda o
  // rótulo do prazo) e volta a "sem modelo" no mesmo reset.
  const nome = useRef<HTMLInputElement>(null);
  const icone = useRef<HTMLInputElement>(null);
  const [modelo, setModelo] = useState<ModeloProjeto | null>(null);

  function usarModelo(m: ModeloProjeto) {
    if (nome.current) nome.current.value = MODELOS[m].nome;
    if (icone.current) icone.current.value = MODELOS[m].icone;
    setModelo(m);
    nome.current?.focus();
  }

  return (
    <ActionForm action={criarProjeto} resetOnSuccess onReset={() => setModelo(null)} style={{ marginTop: 14 }}>
      <input type="hidden" name="modelo" value={modelo ?? ""} />
      <div className="form-group">
        <span className="form-label">
          Começar por um modelo <span>(opcional)</span>
        </span>
        <div className="chips" role="group" aria-label="Começar por um modelo">
          {IDS.map((m) => (
            <button
              key={m}
              type="button"
              className="chip"
              aria-pressed={modelo === m}
              onClick={() => usarModelo(m)}
            >
              {MODELOS[m].icone} {MODELOS[m].nome}
            </button>
          ))}
          {modelo && (
            // o botão some ao tirar o modelo: o foco vai para o nome, como ao escolher um
            <button
              type="button"
              className="chip outra"
              onClick={() => {
                setModelo(null);
                nome.current?.focus();
              }}
            >
              Sem modelo
            </button>
          )}
        </div>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="proj-nome">
          Nome
        </label>
        <input
          ref={nome}
          id="proj-nome"
          name="nome"
          required
          maxLength={80}
          placeholder="Ex.: Reforma do banheiro"
          className="form-control"
        />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="proj-icone">
          Ícone <span>(opcional, um emoji)</span>
        </label>
        <input ref={icone} id="proj-icone" name="icone" maxLength={8} placeholder="📁" className="form-control" />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="proj-orcamento">
          Orçamento total (R$)
        </label>
        <input
          id="proj-orcamento"
          name="orcamento"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          className="form-control"
        />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="proj-inicio">
          Começa em <span>(opcional)</span>
        </label>
        <input id="proj-inicio" name="dataInicio" type="date" aria-describedby="proj-inicio-dica" className="form-control" />
        <p id="proj-inicio-dica" className="form-hint">
          Com início e {modelo ? ANCORA[modelo].toLowerCase() : "data limite"}, o gasto feito nesse período pergunta
          “Faz parte deste projeto?” ao lançar.
        </p>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="proj-limite">
          {modelo ? ANCORA[modelo] : "Data limite"} {!modelo && <span>(opcional)</span>}
        </label>
        <input
          id="proj-limite"
          name="dataLimite"
          type="date"
          required={!!modelo}
          aria-describedby={modelo ? "proj-limite-modelo" : undefined}
          className="form-control"
        />
        {modelo && (
          <p id="proj-limite-modelo" className="form-hint">
            Vamos montar {MODELOS[modelo].etapas.length} etapas e {MODELOS[modelo].tarefas.length} tarefas contando
            para trás a partir dessa data; dá para desfazer.
          </p>
        )}
      </div>
      <EscopoField id="proj-escopo" familia={familia} />
      <button type="submit" className="btn-submit">
        Criar projeto
      </button>
    </ActionForm>
  );
}
