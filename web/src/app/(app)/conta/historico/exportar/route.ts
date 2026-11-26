import { MSG_SEM_SESSAO } from "@/lib/actions";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext } from "@/lib/household";
import { todasAsLinhas } from "@/lib/consulta";
import { linhaCsv } from "@/lib/csv";
import { hojeSP } from "@/lib/periodo";
import type { Auditoria } from "@/lib/supabase/types";

type Linha = Pick<
  Auditoria,
  "id" | "em" | "ator_id" | "ator_nome" | "tabela" | "registro_id" | "titulo" | "acao" | "antes" | "depois"
>;

const CABECALHO = ["id", "quando_utc", "quem", "ator_id", "tabela", "registro_id", "titulo", "acao", "antes", "depois"];

// Baixa o histórico que ESTE usuário enxerga (o banco só devolve o que é do casal e o que é dele) como CSV,
// para guardar uma cópia fora do banco. Cada pessoa exporta o que vê: o que é individual de um não entra
// na cópia do outro.
export async function GET() {
  const ctx = await getHouseholdContext();
  if (!ctx) return new Response(MSG_SEM_SESSAO, { status: 401 });

  const supabase = await createClient();
  let linhas: Linha[];
  try {
    linhas = await todasAsLinhas<Linha>(
      (de, ate) =>
        supabase
          .from("auditoria")
          .select("id, em, ator_id, ator_nome, tabela, registro_id, titulo, acao, antes, depois")
          .eq("household_id", ctx.householdId)
          .order("id", { ascending: true })
          .range(de, ate)
          .returns<Linha[]>(),
      1000,
      200,
    );
  } catch {
    return new Response("Não foi possível gerar o histórico. Confira se a migration 0010 foi aplicada.", {
      status: 500,
    });
  }

  const nomePorUsuario = new Map(ctx.members.map((m) => [m.user_id, m.profiles?.display_name ?? ""]));
  const corpo = [
    linhaCsv(CABECALHO),
    ...linhas.map((e) =>
      linhaCsv([
        e.id,
        e.em,
        // pelo ator_id (o nome gravado é o do perfil na hora e perfil é editável); sem usuário = o banco
        e.ator_id ? (nomePorUsuario.get(e.ator_id) ?? e.ator_nome ?? "") : "banco de dados",
        e.ator_id,
        e.tabela,
        e.registro_id,
        e.titulo,
        e.acao,
        e.antes,
        e.depois,
      ]),
    ),
  ].join("\r\n");

  return new Response(`﻿${corpo}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="historico-fundo-${hojeSP()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
