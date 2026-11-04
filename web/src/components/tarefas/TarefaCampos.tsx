import { PRIORIDADES, STATUS_ABERTOS, type EtapaOpcao, type ProjetoOpcao } from "@/lib/tarefas";
import type { HouseholdMember, Tarefa } from "@/lib/supabase/types";

interface Props {
  // Prefixo dos ids: o formulário de criar e um por cartão convivem na mesma página.
  idPrefix: string;
  members: HouseholdMember[];
  // Nome da família: é o rótulo do escopo compartilhado.
  familia: string;
  projetos: ProjetoOpcao[];
  etapas: EtapaOpcao[];
  // Só na edição: preenche os campos, mostra status e "aguardando de" e esconde o escopo
  // (que não muda depois de criada).
  tarefa?: Tarefa;
}

export function TarefaCampos({ idPrefix, members, familia, projetos, etapas, tarefa }: Props) {
  // "" | "<projetoId>" | "<projetoId>:<etapaId>" — o mesmo formato que a action lê.
  const vinculoAtual = [tarefa?.projeto_id, tarefa?.etapa_id].filter(Boolean).join(":");
  // Projeto concluído só aparece se for o da própria tarefa.
  const disponiveis = projetos.filter((p) => p.status === "Ativo" || p.id === tarefa?.projeto_id);
  // A atribuição só existe em tarefa do Casal; ao criar, vale conforme o escopo escolhido.
  const mostrarAtribuido = !tarefa || tarefa.resp_type === "casal";

  return (
    <>
      <div className="form-group">
        <label className="form-label" htmlFor={`${idPrefix}-titulo`}>
          Título
        </label>
        <input
          id={`${idPrefix}-titulo`}
          name="titulo"
          required
          maxLength={120}
          defaultValue={tarefa?.titulo}
          className="form-control"
        />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor={`${idPrefix}-descricao`}>
          Descrição <span>(opcional)</span>
        </label>
        <textarea
          id={`${idPrefix}-descricao`}
          name="descricao"
          rows={3}
          maxLength={1000}
          defaultValue={tarefa?.descricao ?? ""}
          className="form-control"
        />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor={`${idPrefix}-prazo`}>
          Prazo <span>(opcional)</span>
        </label>
        <input
          id={`${idPrefix}-prazo`}
          name="prazo"
          type="date"
          defaultValue={tarefa?.prazo ?? ""}
          className="form-control"
        />
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor={`${idPrefix}-prioridade`}>
          Prioridade
        </label>
        <select
          id={`${idPrefix}-prioridade`}
          name="prioridade"
          defaultValue={tarefa?.prioridade ?? "Média"}
          className="form-control"
        >
          {PRIORIDADES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>
      {!tarefa && (
        <div className="form-group">
          <label className="form-label" htmlFor={`${idPrefix}-escopo`}>
            Escopo
          </label>
          <select id={`${idPrefix}-escopo`} name="escopo" defaultValue="casal" className="form-control">
            <option value="casal">{familia} (todos veem)</option>
            <option value="eu">Só eu (só eu vejo)</option>
          </select>
        </div>
      )}
      {mostrarAtribuido && (
        <div className="form-group">
          <label className="form-label" htmlFor={`${idPrefix}-atribuido`}>
            Atribuído a {!tarefa && <span>(só se for de todos)</span>}
          </label>
          <select
            id={`${idPrefix}-atribuido`}
            name="atribuidoA"
            defaultValue={tarefa?.atribuido_a ?? ""}
            className="form-control"
          >
            <option value="">Todos</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.profiles?.display_name}
              </option>
            ))}
          </select>
        </div>
      )}
      {tarefa && (
        <>
          <div className="form-group">
            <label className="form-label" htmlFor={`${idPrefix}-status`}>
              Status
            </label>
            <select
              id={`${idPrefix}-status`}
              name="status"
              defaultValue={tarefa.status}
              className="form-control"
            >
              {STATUS_ABERTOS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor={`${idPrefix}-aguardando`}>
              Aguardando de <span>(só se o status for Aguardando)</span>
            </label>
            <input
              id={`${idPrefix}-aguardando`}
              name="aguardandoDe"
              maxLength={120}
              defaultValue={tarefa.aguardando_de ?? ""}
              className="form-control"
            />
          </div>
        </>
      )}
      <div className="form-group">
        <label className="form-label" htmlFor={`${idPrefix}-vinculo`}>
          Projeto <span>(opcional)</span>
        </label>
        <select
          id={`${idPrefix}-vinculo`}
          name="vinculo"
          defaultValue={vinculoAtual}
          className="form-control"
        >
          <option value="">Sem projeto</option>
          {disponiveis.map((p) => (
            <optgroup key={p.id} label={`${p.icone} ${p.nome}`}>
              <option value={p.id}>Projeto inteiro</option>
              {etapas
                .filter((e) => e.projeto_id === p.id)
                .map((e) => (
                  <option key={e.id} value={`${p.id}:${e.id}`}>
                    {e.nome}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
    </>
  );
}
