import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronLeft, Download } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { ausenteNoBanco, unwrap } from "@/lib/consulta";
import { camposAlterados, descreverEvento, resumoDoRegistro } from "@/lib/auditoria";
import { fmtDataHoraTs } from "@/lib/format";
import { PageHead } from "@/components/PageHead";
import type { Auditoria } from "@/lib/supabase/types";

const POR_PAGINA = 50;

type Linha = Pick<Auditoria, "id" | "em" | "ator_id" | "ator_nome" | "tabela" | "titulo" | "acao" | "antes" | "depois">;

export const metadata: Metadata = { title: "Histórico de alterações" };

export default async function HistoricoPage({ searchParams }: { searchParams: Promise<{ antes?: string }> }) {
  const ctx = await exigirHousehold();
  const { antes } = await searchParams;

  const supabase = await createClient();
  // Cursor pelo id (único e crescente): vários registros de uma mesma operação têm o mesmo horário.
  // O banco só devolve o que este usuário pode ver (casal + o que é dele).
  let consulta = supabase
    .from("auditoria")
    .select("id, em, ator_id, ator_nome, tabela, titulo, acao, antes, depois")
    .eq("household_id", ctx.householdId)
    .order("id", { ascending: false })
    .limit(POR_PAGINA + 1);
  if (antes && /^\d{1,15}$/.test(antes)) consulta = consulta.lt("id", Number(antes));
  const resultado = await consulta.returns<Linha[]>();

  const indisponivel = ausenteNoBanco(resultado.error);
  const linhas = indisponivel ? [] : unwrap(resultado);
  const pagina = linhas.slice(0, POR_PAGINA);
  const temMais = linhas.length > POR_PAGINA;

  // Quem fez vem do login (ator_id), não do nome gravado: o nome do perfil é editável, então o
  // `ator_nome` só serve de apoio para quem já saiu da família.
  const nomePorUsuario = new Map(ctx.members.map((m) => [m.user_id, m.profiles?.display_name ?? "Alguém"]));
  function quem(e: Linha): string {
    if (!e.ator_id) return "Banco de dados (sem usuário)";
    if (e.ator_id === ctx.userId) return "Você";
    return nomePorUsuario.get(e.ator_id) ?? `${e.ator_nome ?? "Alguém"} (já não está na família)`;
  }

  return (
    <>
      <Link href="/conta" className="voltar">
        <ChevronLeft size={18} aria-hidden /> Conta
      </Link>
      <PageHead titulo="Histórico de alterações" />

      {indisponivel ? (
        <div className="card">
          <p className="list-meta">
            O histórico ainda não está ativo neste banco: falta aplicar a migration 0010 (veja o README).
          </p>
        </div>
      ) : (
        <>
          <p className="form-hint" style={{ margin: "0 4px 10px" }}>
            Quem criou, alterou ou excluiu cada registro, e quando. O app não permite editar nem apagar este
            histórico, e cada pessoa só vê o que é do casal e o que é seu.
          </p>
          {/* Link comum (não next/link): é um arquivo para baixar, não uma tela. */}
          <a href="/conta/historico/exportar" className="card-link" download>
            Baixar uma cópia (CSV) <Download size={16} aria-hidden />
          </a>

          {pagina.length === 0 ? (
            <div className="empty">
              <p>Nenhum registro ainda.</p>
            </div>
          ) : (
            <div className="card">
              {pagina.map((e) => {
                const detalhes = [...resumoDoRegistro(e), ...camposAlterados(e)];
                return (
                  <div className="list-row" key={e.id}>
                    <div className="list-main">
                      <div className="list-title">{descreverEvento(e)}</div>
                      <div className="list-meta">
                        {quem(e)} · {fmtDataHoraTs(e.em)}
                      </div>
                      {detalhes.length > 0 && <div className="list-meta">{detalhes.join(" · ")}</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {temMais && (
            <Link href={`/conta/historico?antes=${pagina[pagina.length - 1].id}`} className="card-link">
              Ver registros mais antigos <ArrowRight size={16} aria-hidden />
            </Link>
          )}
        </>
      )}
    </>
  );
}
