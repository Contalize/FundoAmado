import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { fmtDataTs } from "@/lib/format";
import { ActionButton } from "@/components/ActionButton";
import { InviteCard } from "@/components/InviteCard";
import type { HouseholdInvite } from "@/lib/supabase/types";
import { revogarConvite } from "../convite-actions";

type Estado = "pendente" | "usado" | "expirado";

const ROTULO: Record<Estado, { texto: string; cor: string }> = {
  pendente: { texto: "Pendente", cor: "var(--amber)" },
  usado: { texto: "Usado", cor: "var(--casal)" },
  expirado: { texto: "Expirado", cor: "var(--ink-3)" },
};

// Fora do componente: new Date() no render é impuro para o lint.
function estadoDoConvite(inv: HouseholdInvite): Estado {
  if (inv.used_at) return "usado";
  return new Date(inv.expires_at) < new Date() ? "expirado" : "pendente";
}

export default async function ConvitesPage() {
  const ctx = await exigirHousehold();

  const supabase = await createClient();
  const { data } = await supabase
    .from("household_invites")
    .select("id, household_id, code, created_by, expires_at, used_by, used_at, created_at")
    .eq("household_id", ctx.householdId)
    .order("created_at", { ascending: false })
    .returns<HouseholdInvite[]>();
  // Falha na consulta = lista vazia (a página continua útil).
  const convites = (data ?? []).map((inv) => ({ inv, estado: estadoDoConvite(inv) }));

  const completa = ctx.members.length >= ctx.maxMembers;
  const temPendente = convites.some((c) => c.estado === "pendente");

  return (
    <>
      <div className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontWeight: 700,
            fontSize: 14,
            marginBottom: 12,
          }}
        >
          <span>Membros</span>
          <span style={{ color: "var(--ink-3)" }}>{ctx.members.length} de {ctx.maxMembers}</span>
        </div>
        {ctx.members.map((m) => (
          <div
            key={m.id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              gap: 10,
              fontSize: 13,
              marginBottom: 8,
            }}
          >
            <span style={{ fontWeight: 600 }}>{m.profiles?.display_name ?? "—"}</span>
            <span style={{ color: "var(--ink-3)" }}>Entrou em {fmtDataTs(m.joined_at)}</span>
          </div>
        ))}
      </div>

      {completa ? (
        <div className="card">
          <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 6 }}>Família completa</div>
          <p style={{ fontSize: 12.5, color: "var(--grey)" }}>
            Já são {ctx.maxMembers} pessoas, então não dá para gerar novos convites.
          </p>
        </div>
      ) : (
        !temPendente && <InviteCard />
      )}

      {convites.length > 0 && (
        <>
          <div style={{ fontWeight: 700, fontSize: 14, margin: "18px 4px 10px" }}>Convites</div>
          {convites.map(({ inv, estado }) => {
            const usadoPor =
              ctx.members.find((m) => m.user_id === inv.used_by)?.profiles?.display_name ?? "—";
            return (
              <div
                className="card"
                key={inv.id}
                style={{ opacity: estado === "pendente" ? 1 : 0.7 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    {estado === "pendente" && (
                      <div
                        style={{
                          fontSize: 20,
                          fontWeight: 800,
                          letterSpacing: 2,
                          color: "var(--teal-dk)",
                          marginBottom: 2,
                        }}
                      >
                        {inv.code}
                      </div>
                    )}
                    <div style={{ fontSize: 12, color: "var(--ink-3)" }}>
                      {estado === "pendente" && `Válido até ${fmtDataTs(inv.expires_at)}`}
                      {estado === "expirado" && `Expirou em ${fmtDataTs(inv.expires_at)}`}
                      {estado === "usado" &&
                        `Por ${usadoPor} em ${fmtDataTs(inv.used_at ?? "")}`}
                    </div>
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      flexShrink: 0,
                      color: ROTULO[estado].cor,
                    }}
                  >
                    {ROTULO[estado].texto}
                  </div>
                </div>
                {estado === "pendente" && (
                  <div className="row-actions">
                    <ActionButton
                      className="row-action-btn excluir"
                      label="Revogar"
                      confirmMsg="Revogar este convite? O código deixa de funcionar."
                      action={revogarConvite.bind(null, inv.id)}
                    />
                  </div>
                )}
                {estado === "expirado" && (
                  <div className="row-actions">
                    <ActionButton label="Remover" action={revogarConvite.bind(null, inv.id)} />
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
    </>
  );
}
