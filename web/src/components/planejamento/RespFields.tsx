import type { HouseholdMember } from "@/lib/supabase/types";

// A divisão do casal não é perguntada (nenhum número do app a usa): o gasto do casal entra 50/50.
export function RespFields({
  members,
  meuMembroId,
}: {
  members: HouseholdMember[];
  meuMembroId: string;
}) {
  return (
    <>
      <div className="form-group">
        <label className="form-label" htmlFor="resp">
          Responsável
        </label>
        <select id="resp" name="resp" className="form-control" defaultValue="casal">
          <option value="casal">Casal</option>
          {members
            .filter((m) => m.id === meuMembroId)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.profiles?.display_name} (só eu vejo)
              </option>
            ))}
        </select>
      </div>
      <input type="hidden" name="splitPct" value={members.length > 1 ? 50 : 100} />
    </>
  );
}
