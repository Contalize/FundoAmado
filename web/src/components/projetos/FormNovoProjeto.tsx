"use client";

import { useRef } from "react";
import { ActionForm } from "@/components/ActionForm";
import { EscopoField } from "@/components/projetos/EscopoField";
import { criarProjeto } from "@/app/(app)/projetos/actions";

// Atalho de um toque: preenche só nome e ícone. Orçamento e prazo ficam com quem cria: um valor
// "sugerido" sem base viraria o teto do projeto sem ninguém ter decidido.
const MODELOS = [
  { nome: "Casamento", icone: "💍" },
  { nome: "Reforma", icone: "🔨" },
  { nome: "Imóvel", icone: "🏠" },
  { nome: "Viagem", icone: "✈️" },
];

export function FormNovoProjeto({ familia }: { familia: string }) {
  // Campos não controlados: o "limpar ao criar" do ActionForm (form.reset) zera tudo, inclusive o que o modelo
  // preencheu; com value controlado o nome do projeto criado ficaria no formulário.
  const nome = useRef<HTMLInputElement>(null);
  const icone = useRef<HTMLInputElement>(null);

  function usarModelo(m: (typeof MODELOS)[number]) {
    if (nome.current) nome.current.value = m.nome;
    if (icone.current) icone.current.value = m.icone;
    nome.current?.focus();
  }

  return (
    <ActionForm action={criarProjeto} resetOnSuccess style={{ marginTop: 14 }}>
      <div className="form-group">
        <span className="form-label">
          Começar por um modelo <span>(opcional)</span>
        </span>
        <div className="chips" role="group" aria-label="Começar por um modelo">
          {MODELOS.map((m) => (
            <button key={m.nome} type="button" className="chip" onClick={() => usarModelo(m)}>
              {m.icone} {m.nome}
            </button>
          ))}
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
          type="number"
          min={0}
          step="0.01"
          inputMode="decimal"
          defaultValue={0}
          className="form-control"
        />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="proj-limite">
          Data limite <span>(opcional)</span>
        </label>
        <input id="proj-limite" name="dataLimite" type="date" className="form-control" />
      </div>
      <EscopoField id="proj-escopo" familia={familia} />
      <button type="submit" className="btn-submit">
        Criar projeto
      </button>
    </ActionForm>
  );
}
