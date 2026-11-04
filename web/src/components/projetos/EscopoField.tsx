// Escopo de projeto/meta: a família (todos veem) ou só o próprio usuário. Sem divisão de %.
// `familia` é o nome da família; sem ele (FormNovoProjeto, ainda não passa) fica "Casal".
export function EscopoField({ id, familia = "Casal" }: { id: string; familia?: string }) {
  return (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>
        Responsável
      </label>
      <select id={id} name="escopo" className="form-control" defaultValue="casal">
        <option value="casal">{familia} (todos veem)</option>
        <option value="eu">Só eu (só eu vejo)</option>
      </select>
    </div>
  );
}
