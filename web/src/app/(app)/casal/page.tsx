import type { Metadata } from "next";
import Link from "next/link";
import { CalendarHeart, Compass, Heart, Receipt, Scale, SlidersHorizontal, Sparkles, UserRound } from "lucide-react";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { PageHead } from "@/components/PageHead";
import { fmtDataBR } from "@/lib/format";
import { ausenteNoBanco } from "@/lib/consulta";
import { exigirHousehold } from "@/lib/household";
import { hojeSP } from "@/lib/periodo";
import { createClient } from "@/lib/supabase/server";
import {
  alternarIdeiaRealizada,
  criarEventoCasal,
  criarIdeiaCasal,
  excluirEventoCasal,
  excluirIdeiaCasal,
} from "./actions";

export const metadata: Metadata = { title: "Espaço do casal" };

interface EventoCasal {
  id: string;
  title: string;
  notes: string | null;
  starts_on: string;
  kind: "marco" | "agenda";
}

interface IdeiaCasal {
  id: string;
  title: string;
  kind: "lugar" | "restaurante" | "viagem";
  url: string | null;
  done_on: string | null;
}

const ROTULO_IDEIA: Record<IdeiaCasal["kind"], string> = {
  restaurante: "Restaurante",
  viagem: "Viagem",
  lugar: "Passeio / Lugar",
};

function rotuloDistanciaDias(dataIso: string, hojeIso: string): string {
  const tAlvo = new Date(`${dataIso}T12:00:00Z`).getTime();
  const tHoje = new Date(`${hojeIso}T12:00:00Z`).getTime();
  const diff = Math.round((tAlvo - tHoje) / (1000 * 60 * 60 * 24));
  if (diff === 0) return "Hoje";
  if (diff > 0) return diff === 1 ? "Falta 1 dia" : `Faltam ${diff} dias`;
  const passados = Math.abs(diff);
  return passados === 1 ? "Há 1 dia" : `Há ${passados} dias`;
}

export default async function CasalPage() {
  const ctx = await exigirHousehold();
  const supabase = await createClient();
  const hoje = hojeSP();

  const [resEventos, resIdeias] = await Promise.all([
    supabase
      .from("couple_events")
      .select("id, title, notes, starts_on, kind")
      .eq("household_id", ctx.householdId)
      .order("starts_on", { ascending: false })
      .returns<EventoCasal[]>(),
    supabase
      .from("date_ideas")
      .select("id, title, kind, url, done_on")
      .eq("household_id", ctx.householdId)
      .order("created_at", { ascending: false })
      .returns<IdeiaCasal[]>(),
  ]);

  if (resEventos.error && !ausenteNoBanco(resEventos.error)) throw resEventos.error;
  if (resIdeias.error && !ausenteNoBanco(resIdeias.error)) throw resIdeias.error;

  const eventos = resEventos.data ?? [];
  const ideias = resIdeias.data ?? [];

  return (
    <>
      <PageHead titulo="Espaço do casal" />

      <nav className="plan-pill-bar" aria-label="Atalhos do casal">
        <span className="plan-pill active" aria-current="page">
          <Heart size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} aria-hidden />
          Agenda e ideias
        </span>
        <Link href="/lancamentos/divisao" className="plan-pill">
          <Scale size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} aria-hidden />
          Acerto de contas
        </Link>
        <Link href="/conta" className="plan-pill">
          <UserRound size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} aria-hidden />
          Conta e convites
        </Link>
        <Link href="/modulos" className="plan-pill">
          <SlidersHorizontal size={14} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} aria-hidden />
          Módulos
        </Link>
      </nav>

      {/* Linha do tempo e Agenda Compartilhada */}
      <section className="card">
        <div className="card-title">
          <CalendarHeart size={18} aria-hidden /> Linha do tempo e agenda ({eventos.length})
        </div>
        {eventos.length === 0 ? (
          <p className="list-meta">Registrem datas especiais, aniversários, viagens e compromissos do casal.</p>
        ) : (
          <ul className="compra-lista">
            {eventos.map((ev) => {
              const badgeDias = rotuloDistanciaDias(ev.starts_on, hoje);
              return (
                <li key={ev.id} className="compra-item" style={{ padding: "10px 0", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ fontWeight: 600, fontSize: 15, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span>
                        {ev.kind === "marco" ? (
                          <Sparkles size={14} style={{ display: "inline", color: "var(--casal)", marginRight: 4 }} aria-hidden />
                        ) : null}
                        {ev.title}
                      </span>
                      <span className="tag-novo" style={{ marginRight: 0 }}>
                        {badgeDias}
                      </span>
                    </div>
                    <div className="list-meta">
                      {fmtDataBR(ev.starts_on)} · {ev.kind === "marco" ? "Marco da história" : "Agenda"}
                      {ev.notes && ` · ${ev.notes}`}
                    </div>
                  </div>
                  <ActionButton
                    className="row-action-btn excluir"
                    label="Excluir"
                    confirmMsg={`Excluir a data "${ev.title}"?`}
                    action={excluirEventoCasal.bind(null, ev.id)}
                  />
                </li>
              );
            })}
          </ul>
        )}

        <details className="compra-mais" style={{ marginTop: 12 }}>
          <summary>Adicionar marco ou compromisso</summary>
          <ActionForm action={criarEventoCasal} resetOnSuccess style={{ marginTop: 8 }}>
            <div className="compra-mais-campos">
              <div>
                <label className="form-label" style={{ fontSize: 12 }} htmlFor="evento-titulo">
                  O que é
                </label>
                <input
                  id="evento-titulo"
                  name="title"
                  className="form-control"
                  placeholder="Ex.: Aniversário de casamento, Jantar de comemoração"
                  maxLength={100}
                  required
                />
              </div>
              <div>
                <label className="form-label" style={{ fontSize: 12 }} htmlFor="evento-data">
                  Data
                </label>
                <input id="evento-data" name="starts_on" type="date" defaultValue={hoje} className="form-control" required />
              </div>
              <div>
                <span className="form-label" style={{ fontSize: 12 }}>
                  Tipo de data
                </span>
                <div className="chips" role="radiogroup" aria-label="Tipo de data">
                  <label className="chip">
                    <input
                      type="radio"
                      name="kind"
                      value="agenda"
                      defaultChecked
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Compromisso na agenda
                  </label>
                  <label className="chip">
                    <input
                      type="radio"
                      name="kind"
                      value="marco"
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Marco na linha do tempo
                  </label>
                </div>
              </div>
              <div>
                <label className="form-label" style={{ fontSize: 12 }} htmlFor="evento-obs">
                  Observação ou lembrança (opcional)
                </label>
                <input id="evento-obs" name="notes" className="form-control" maxLength={500} />
              </div>
              <button type="submit" className="btn-submit">
                Salvar data
              </button>
            </div>
          </ActionForm>
        </details>
      </section>

      {/* Ideias de Date: Restaurantes, Lugares e Viagens Desejadas */}
      <section className="card">
        <div className="card-title">
          <Compass size={18} aria-hidden /> Lugares, restaurantes e viagens desejadas ({ideias.length})
        </div>
        {ideias.length === 0 ? (
          <p className="list-meta">Guarde restaurantes, passeios e viagens que vocês querem fazer juntos.</p>
        ) : (
          <ul className="compra-lista">
            {ideias.map((id) => (
              <li
                key={id.id}
                className={`compra-item${id.done_on ? " feito" : ""}`}
                style={{ padding: "10px 0", gap: 8, flexWrap: "wrap" }}
              >
                <div style={{ flex: 1, minWidth: 180 }}>
                  <div className="compra-nome" style={{ fontSize: 15 }}>
                    {id.title}
                  </div>
                  <div className="list-meta">
                    {ROTULO_IDEIA[id.kind]}
                    {id.done_on && ` · Realizado em ${fmtDataBR(id.done_on)}`}
                    {id.url && (
                      <>
                        {" "}
                        ·{" "}
                        <a href={id.url} target="_blank" rel="noopener noreferrer">
                          Abrir link
                        </a>
                      </>
                    )}
                  </div>
                </div>
                {id.done_on && (
                  <Link href="/lancamentos/novo?tipo=Despesa" className="row-action-btn">
                    <Receipt size={14} aria-hidden />
                    Lançar gasto
                  </Link>
                )}
                <ActionButton
                  className="row-action-btn pago"
                  label={id.done_on ? "Desmarcar" : "Já fomos!"}
                  action={alternarIdeiaRealizada.bind(null, id.id, !id.done_on)}
                />
                <ActionButton
                  className="row-action-btn excluir"
                  label="Excluir"
                  confirmMsg={`Excluir a ideia "${id.title}"?`}
                  action={excluirIdeiaCasal.bind(null, id.id)}
                />
              </li>
            ))}
          </ul>
        )}

        <details className="compra-mais" style={{ marginTop: 12 }}>
          <summary>Adicionar restaurante, lugar ou viagem desejada</summary>
          <ActionForm action={criarIdeiaCasal} resetOnSuccess style={{ marginTop: 8 }}>
            <div className="compra-mais-campos">
              <div>
                <label className="form-label" style={{ fontSize: 12 }} htmlFor="ideia-titulo">
                  Nome
                </label>
                <input
                  id="ideia-titulo"
                  name="title"
                  className="form-control"
                  placeholder="Ex.: Trattoria do Centro, Viagem para Gramado"
                  maxLength={100}
                  required
                />
              </div>
              <div>
                <span className="form-label" style={{ fontSize: 12 }}>
                  Categoria
                </span>
                <div className="chips" role="radiogroup" aria-label="Categoria">
                  <label className="chip">
                    <input
                      type="radio"
                      name="kind"
                      value="restaurante"
                      defaultChecked
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Restaurante
                  </label>
                  <label className="chip">
                    <input
                      type="radio"
                      name="kind"
                      value="lugar"
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Passeio / Lugar
                  </label>
                  <label className="chip">
                    <input
                      type="radio"
                      name="kind"
                      value="viagem"
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Viagem
                  </label>
                </div>
              </div>
              <div>
                <label className="form-label" style={{ fontSize: 12 }} htmlFor="ideia-link">
                  Link do Instagram ou Google Maps (opcional)
                </label>
                <input id="ideia-link" name="url" type="url" className="form-control" placeholder="https://..." maxLength={500} />
              </div>
              <button type="submit" className="btn-submit">
                Salvar na lista do casal
              </button>
            </div>
          </ActionForm>
        </details>
      </section>
    </>
  );
}
