import type { HouseholdMember } from "@/lib/supabase/types";

export function RespFields({
  members,
  meuMembroId,
}: {
  members: HouseholdMember[];
  meuMembroId: string;
}) {
  const primeiro = members[0]?.profiles?.display_name ?? "1º membro";
  return (
    <>
      <div className="form-group">
        <label className="form-label" htmlFor="resp">
          Responsável
        </label>
        <select id="resp" name="resp" className="form-control" defaultValue="casal">
          <option value="casal">Casal (dividido)</option>
          {members
            .filter((m) => m.id === meuMembroId)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.profiles?.display_name} (só eu vejo)
              </option>
            ))}
        </select>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor="splitPct">
          % de {primeiro} (só se for Casal)
        </label>
        <input
          id="splitPct"
          name="splitPct"
          type="number"
          min={0}
          max={100}
          step="0.01"
          defaultValue={50}
          className="form-control"
        />
      </div>
    </>
  );
}
