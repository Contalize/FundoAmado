import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CalendarClock, CheckSquare, FolderKanban, Home, ShieldCheck, Wrench } from "lucide-react";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { PageHead } from "@/components/PageHead";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { ausenteNoBanco } from "@/lib/consulta";
import { exigirHousehold } from "@/lib/household";
import { hojeSP } from "@/lib/periodo";
import { createClient } from "@/lib/supabase/server";
import {
  adicionarItemCasa,
  adicionarRotinaSugerida,
  avancarStatusItemCasa,
  concluirRotinaDomestica,
  criarRotinaDomestica,
  excluirItemCasa,
  excluirRotinaDomestica,
} from "./actions";

export const metadata: Metadata = { title: "Nossa Casa" };

interface HomeItem {
  id: string;
  room: string;
  name: string;
  kind: "item" | "eletrodomestico" | "reforma" | "enxoval";
  status: "desejado" | "comprado" | "instalado";
  price: number | null;
  warranty_until: string | null;
  next_maintenance_on: string | null;
}

interface ChoreItem {
  id: string;
  title: string;
  every_days: number;
  assigned_member_id: string | null;
  last_done_on: string | null;
  next_due_on: string;
}

const PROXIMO_STATUS: Record<HomeItem["status"], HomeItem["status"]> = {
  desejado: "comprado",
  comprado: "instalado",
  instalado: "desejado",
};

const ROTULO_STATUS: Record<HomeItem["status"], string> = {
  desejado: "Desejado",
  comprado: "Comprado",
  instalado: "Instalado",
};

const ROTINAS_SUGERIDAS = [
  { title: "Trocar roupa de cama", everyDays: 7, label: "+ Trocar roupa de cama (7d)" },
  { title: "Limpar filtros de ar/exaustor", everyDays: 90, label: "+ Limpar filtros de ar/exaustor (90d)" },
  { title: "Limpar caixa de gordura/sifões", everyDays: 60, label: "+ Limpar caixa de gordura/sifões (60d)" },
  { title: "Revisar extintor/gás", everyDays: 180, label: "+ Revisar extintor/gás (180d)" },
] as const;

export default async function NossaCasaPage() {
  const ctx = await exigirHousehold();
  const supabase = await createClient();
  const hoje = hojeSP();

  const [resInv, resChores] = await Promise.all([
    supabase
      .from("home_inventory")
      .select("id, room, name, kind, status, price, warranty_until, next_maintenance_on")
      .eq("household_id", ctx.householdId)
      .order("room")
      .order("name")
      .returns<HomeItem[]>(),
    supabase
      .from("chore_schedules")
      .select("id, title, every_days, assigned_member_id, last_done_on, next_due_on")
      .eq("household_id", ctx.householdId)
      .order("next_due_on")
      .returns<ChoreItem[]>(),
  ]);

  if (resInv.error && !ausenteNoBanco(resInv.error)) throw resInv.error;
  if (resChores.error && !ausenteNoBanco(resChores.error)) throw resChores.error;

  const inventario = resInv.data ?? [];
  const rotinas = resChores.data ?? [];
  const comodos = [...new Set(inventario.map((i) => i.room))];
  const nomesMembros = new Map(ctx.members.map((m) => [m.id, m.profiles?.display_name ?? "Membro"]));

  // Resumo financeiro do Enxoval/Casa + alerta de garantias vencendo nos próximos 60 dias
  const itensDesejados = inventario.filter((i) => i.status === "desejado");
  const itensAdquiridos = inventario.filter((i) => i.status === "comprado" || i.status === "instalado");
  const totalDesejado = itensDesejados.reduce((acc, i) => acc + (i.price ?? 0), 0);
  const totalCompradoInstalado = itensAdquiridos.reduce((acc, i) => acc + (i.price ?? 0), 0);

  const dLimite60 = new Date(`${hoje}T12:00:00Z`);
  dLimite60.setUTCDate(dLimite60.getUTCDate() + 60);
  const limiteGarantia60d = dLimite60.toISOString().slice(0, 10);
  const garantiasVencendo60d = inventario.filter(
    (i) => i.warranty_until != null && i.warranty_until >= hoje && i.warranty_until <= limiteGarantia60d,
  );

  const titulosRotinasAtuais = new Set(rotinas.map((r) => r.title.toLowerCase()));
  const sugestoesDisponiveis =
    rotinas.length < 6
      ? ROTINAS_SUGERIDAS.filter((s) => !titulosRotinasAtuais.has(s.title.toLowerCase()))
      : [];

  return (
    <>
      <PageHead titulo="Nossa Casa" />

      <nav className="plan-pill-bar" aria-label="Atalhos da casa">
        <span className="plan-pill active" aria-current="page">
          Inventário e rotina
        </span>
        <Link href="/projetos" className="plan-pill">
          <FolderKanban size={15} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} aria-hidden />
          Projetos e reforma
        </Link>
        <Link href="/tarefas" className="plan-pill">
          <CheckSquare size={15} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} aria-hidden />
          Tarefas e pendências
        </Link>
      </nav>

      {/* Resumo Financeiro do Enxoval/Casa e Alerta de Garantias */}
      <div className="kpi-grid">
        <div className="kpi amber">
          <div className="kpi-label">Total desejado (a comprar)</div>
          <div className="kpi-val">{fmtBRL(totalDesejado)}</div>
          <div className="kpi-sub">
            {itensDesejados.length} {itensDesejados.length === 1 ? "item pendente" : "itens pendentes"}
          </div>
        </div>
        <div className="kpi receita">
          <div className="kpi-label">Total já comprado ou instalado</div>
          <div className="kpi-val">{fmtBRL(totalCompradoInstalado)}</div>
          <div className="kpi-sub">
            {itensAdquiridos.length} {itensAdquiridos.length === 1 ? "item adquirido" : "itens adquiridos"}
          </div>
        </div>
        {garantiasVencendo60d.length > 0 && (
          <div className="kpi full" style={{ borderColor: "var(--amber)", background: "#fffbeb" }}>
            <div className="kpi-label" style={{ color: "var(--amber)", display: "flex", alignItems: "center", gap: 6 }}>
              <AlertTriangle size={14} aria-hidden /> Garantias vencendo nos próximos 60 dias ({garantiasVencendo60d.length})
            </div>
            <div className="kpi-sub" style={{ color: "var(--ink)", marginTop: 4 }}>
              {garantiasVencendo60d.map((g, idx) => (
                <span key={g.id}>
                  {idx > 0 ? " · " : ""}
                  <strong>{g.name}</strong> ({g.room}) até {fmtDataBR(g.warranty_until!)}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Rotina de tarefas domésticas */}
      <section className="card">
        <div className="card-title">
          <CalendarClock size={18} aria-hidden /> Rotina doméstica ({rotinas.length})
        </div>
        {rotinas.length === 0 ? (
          <p className="list-meta">Nenhuma rotina cadastrada ainda (ex.: trocar lençóis, limpar filtro do ar).</p>
        ) : (
          <ul className="compra-lista">
            {rotinas.map((r) => {
              const vencida = r.next_due_on <= hoje;
              const resp = r.assigned_member_id ? nomesMembros.get(r.assigned_member_id) : "Casal";
              return (
                <li key={r.id} className="compra-item" style={{ padding: "10px 0", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ fontWeight: 600, fontSize: 15 }}>{r.title}</div>
                    <div className="list-meta" style={{ color: vencida ? "var(--red)" : undefined }}>
                      A cada {r.every_days}d · {resp} · Próxima: {fmtDataBR(r.next_due_on)}
                      {r.next_due_on < hoje ? " · atrasada" : r.next_due_on === hoje ? " · hoje" : ""}
                    </div>
                  </div>
                  <ActionButton
                    className="row-action-btn pago"
                    label="Feito hoje"
                    action={concluirRotinaDomestica.bind(null, r.id, r.every_days)}
                  />
                  <ActionButton
                    className="row-action-btn excluir"
                    label="Excluir"
                    confirmMsg={`Excluir a rotina "${r.title}"?`}
                    action={excluirRotinaDomestica.bind(null, r.id)}
                  />
                </li>
              );
            })}
          </ul>
        )}

        {sugestoesDisponiveis.length > 0 && (
          <div className="compra-frequentes">
            <span className="compra-frequentes-titulo">Adicionar em 1 toque</span>
            <div className="chips">
              {sugestoesDisponiveis.map((s) => (
                <ActionButton
                  key={s.title}
                  className="chip"
                  label={s.label}
                  okMsg={`Rotina "${s.title}" adicionada.`}
                  action={adicionarRotinaSugerida.bind(null, s.title, s.everyDays)}
                />
              ))}
            </div>
          </div>
        )}

        <details className="compra-mais" style={{ marginTop: 12 }}>
          <summary>Nova rotina doméstica</summary>
          <ActionForm action={criarRotinaDomestica} resetOnSuccess style={{ marginTop: 8 }}>
            <div className="compra-mais-campos">
              <div>
                <label className="form-label" style={{ fontSize: 12 }} htmlFor="rotina-titulo">
                  Rotina
                </label>
                <input
                  id="rotina-titulo"
                  name="title"
                  className="form-control"
                  placeholder="Ex.: Limpar filtro do ar-condicionado"
                  maxLength={80}
                  required
                />
              </div>
              <div>
                <label className="form-label" style={{ fontSize: 12 }} htmlFor="rotina-dias">
                  Frequência (a cada N dias)
                </label>
                <input
                  id="rotina-dias"
                  name="every_days"
                  type="number"
                  min="1"
                  max="365"
                  defaultValue="7"
                  className="form-control"
                  placeholder="A cada N dias"
                  required
                />
              </div>
              <div>
                <span className="form-label" style={{ fontSize: 12 }}>
                  Responsável
                </span>
                <div className="chips" role="radiogroup" aria-label="Responsável">
                  <label className="chip">
                    <input
                      type="radio"
                      name="assigned_member_id"
                      value=""
                      defaultChecked
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Casal (ambos)
                  </label>
                  {ctx.members.map((m) => (
                    <label key={m.id} className="chip">
                      <input
                        type="radio"
                        name="assigned_member_id"
                        value={m.id}
                        style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                      />
                      {m.profiles?.display_name ?? "Membro"}
                    </label>
                  ))}
                </div>
              </div>
              <button type="submit" className="btn-submit">
                Adicionar rotina
              </button>
            </div>
          </ActionForm>
        </details>
      </section>

      {/* Inventário, Enxoval e Eletrodomésticos por Cômodo */}
      <section className="card">
        <div className="card-title">
          <Home size={18} aria-hidden /> Enxoval, eletrodomésticos e garantias ({inventario.length})
        </div>

        {comodos.length === 0 ? (
          <p className="list-meta">
            Cadastre itens do enxoval, reforma ou eletrodomésticos por cômodo, com controle de garantia e manutenção.
          </p>
        ) : (
          comodos.map((comodo) => (
            <div key={comodo} style={{ marginTop: 12 }}>
              <h3 className="compra-secao">{comodo}</h3>
              <ul className="compra-lista">
                {inventario
                  .filter((i) => i.room === comodo)
                  .map((item) => (
                    <li key={item.id} className="compra-item" style={{ padding: "10px 0", gap: 8, flexWrap: "wrap" }}>
                      <div style={{ flex: 1, minWidth: 180 }}>
                        <div style={{ fontWeight: 600, fontSize: 15 }}>
                          {item.name}
                          {item.price != null && <span className="compra-qtd"> · {fmtBRL(item.price)}</span>}
                        </div>
                        <div className="list-meta">
                          {ROTULO_STATUS[item.status]}
                          {item.warranty_until && (
                            <>
                              {" "}
                              · <ShieldCheck size={12} style={{ display: "inline" }} aria-hidden /> Garantia até{" "}
                              {fmtDataBR(item.warranty_until)}
                            </>
                          )}
                          {item.next_maintenance_on && (
                            <>
                              {" "}
                              · <Wrench size={12} style={{ display: "inline" }} aria-hidden /> Manutenção{" "}
                              {fmtDataBR(item.next_maintenance_on)}
                            </>
                          )}
                        </div>
                      </div>
                      <ActionButton
                        className="row-action-btn"
                        label={ROTULO_STATUS[PROXIMO_STATUS[item.status]]}
                        okMsg={
                          item.status === "desejado"
                            ? "Item marcado como comprado."
                            : undefined
                        }
                        action={avancarStatusItemCasa.bind(null, item.id, PROXIMO_STATUS[item.status])}
                      />
                      <ActionButton
                        className="row-action-btn excluir"
                        label="Excluir"
                        confirmMsg={`Excluir "${item.name}" do inventário da casa?`}
                        action={excluirItemCasa.bind(null, item.id)}
                      />
                    </li>
                  ))}
              </ul>
            </div>
          ))
        )}

        <details className="compra-mais" style={{ marginTop: 12 }}>
          <summary>Cadastrar item / eletrodoméstico no cômodo</summary>
          <ActionForm action={adicionarItemCasa} resetOnSuccess style={{ marginTop: 8 }}>
            <div className="compra-mais-campos">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 8 }}>
                <div>
                  <label className="form-label" style={{ fontSize: 12 }} htmlFor="item-comodo">
                    Cômodo
                  </label>
                  <input
                    id="item-comodo"
                    name="room"
                    className="form-control"
                    placeholder="Ex.: Cozinha, Sala"
                    maxLength={40}
                    required
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: 12 }} htmlFor="item-nome">
                    Item
                  </label>
                  <input
                    id="item-nome"
                    name="name"
                    className="form-control"
                    placeholder="Ex.: Geladeira inverter"
                    maxLength={80}
                    required
                  />
                </div>
              </div>
              <div>
                <span className="form-label" style={{ fontSize: 12 }}>
                  Tipo
                </span>
                <div className="chips" role="radiogroup" aria-label="Tipo">
                  <label className="chip">
                    <input
                      type="radio"
                      name="kind"
                      value="enxoval"
                      defaultChecked
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Enxoval
                  </label>
                  <label className="chip">
                    <input
                      type="radio"
                      name="kind"
                      value="eletrodomestico"
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Eletrodoméstico
                  </label>
                  <label className="chip">
                    <input
                      type="radio"
                      name="kind"
                      value="reforma"
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Reforma
                  </label>
                  <label className="chip">
                    <input
                      type="radio"
                      name="kind"
                      value="item"
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Outro item
                  </label>
                </div>
              </div>
              <div>
                <span className="form-label" style={{ fontSize: 12 }}>
                  Status
                </span>
                <div className="chips" role="radiogroup" aria-label="Status">
                  <label className="chip">
                    <input
                      type="radio"
                      name="status"
                      value="desejado"
                      defaultChecked
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Desejado
                  </label>
                  <label className="chip">
                    <input
                      type="radio"
                      name="status"
                      value="comprado"
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Comprado
                  </label>
                  <label className="chip">
                    <input
                      type="radio"
                      name="status"
                      value="instalado"
                      style={{ accentColor: "var(--teal-dk)", margin: 0 }}
                    />
                    Instalado
                  </label>
                </div>
              </div>
              <div>
                <label className="form-label" style={{ fontSize: 12 }} htmlFor="item-valor">
                  Valor estimado ou pago (R$)
                </label>
                <input
                  id="item-valor"
                  name="price"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  className="form-control"
                  placeholder="0,00"
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 8 }}>
                <div>
                  <label className="form-label" style={{ fontSize: 12 }} htmlFor="item-garantia">
                    Garantia até (opcional)
                  </label>
                  <input id="item-garantia" name="warranty_until" type="date" className="form-control" />
                </div>
                <div>
                  <label className="form-label" style={{ fontSize: 12 }} htmlFor="item-manutencao">
                    Próxima manutenção (opcional)
                  </label>
                  <input id="item-manutencao" name="next_maintenance_on" type="date" className="form-control" />
                </div>
              </div>
              <button type="submit" className="btn-submit">
                Salvar item da casa
              </button>
            </div>
          </ActionForm>
        </details>
      </section>
    </>
  );
}
