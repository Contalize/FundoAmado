// Escopo de projeto/meta: Casal (os dois veem) ou só o próprio usuário. Sem divisão de %.
export function EscopoField({ id }: { id: string }) {
  return (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>
        Responsável
      </label>
      <select id={id} name="escopo" className="form-control" defaultValue="casal">
        <option value="casal">Casal (os dois veem)</option>
        <option value="eu">Só eu (só eu vejo)</option>
      </select>
    </div>
  );
}
