// Escopo de projeto/meta: a família (todos veem) ou só o próprio usuário. Sem divisão de %.
// `familia` é o nome da família (ctx.householdName), nunca um rótulo fixo como "Casal".
export function EscopoField({ id, familia }: { id: string; familia: string }) {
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
