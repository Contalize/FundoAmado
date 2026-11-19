"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext } from "@/lib/household";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { ausenteNoBanco } from "@/lib/consulta";
import { msgErro } from "@/lib/erros";
import { ehUuid, numero, texto, VALOR_MAXIMO } from "@/lib/form";
import { fixosJaCobertos, vencimentoNaJanela } from "@/lib/fixos";
import { categoriaServeTipo } from "@/lib/lancamentos";
import { hojeSP, rangeDoMes } from "@/lib/periodo";
import { somarMeses } from "@/lib/projecao";
import type { ReceitaFixa } from "@/lib/supabase/types";

// Receitas fixas (0031): salário e outras entradas que se repetem. Sempre individuais (de quem cadastra).

function revalidar() {
  revalidatePath("/orcamento");
  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
}

export async function criarReceitaFixa(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const descricao = texto(formData, "descricao");
    const categoriaId = texto(formData, "categoriaId");
    const formaPagamentoId = texto(formData, "formaPagamentoId");
    const valor = numero(formData, "valor");
    const dia = Math.floor(numero(formData, "dia"));
    if (!descricao || !categoriaId || !formaPagamentoId) return falha("Preencha todos os campos.");
    if (descricao.length > 200) return falha("A descrição pode ter até 200 caracteres.");
    if (!(valor > 0)) return falha("Valor inválido.");
    if (valor >= VALOR_MAXIMO) return falha("Valor acima do limite.");
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) return falha("Dia de recebimento inválido.");
    if (!ehUuid(categoriaId) || !ehUuid(formaPagamentoId)) return falha("Categoria ou forma inválida.");

    // Categoria e forma têm que ser da família (a chave estrangeira aceitaria o uuid de outra) e a categoria tem que
    // servir a receita.
    const [{ data: categoria }, { data: forma }] = await Promise.all([
      supabase
        .from("categorias")
        .select("nivel1")
        .eq("id", categoriaId)
        .eq("household_id", ctx.householdId)
        .maybeSingle<{ nivel1: string }>(),
      supabase
        .from("formas_pagamento")
        .select("nome")
        .eq("id", formaPagamentoId)
        .eq("household_id", ctx.householdId)
        .maybeSingle<{ nome: string }>(),
    ]);
    if (!categoria || !categoriaServeTipo(categoria.nivel1, "Receita")) return falha("Categoria inválida para receita.");
    // Receita não cai em Crédito (o formulário já não oferece; aqui fecha a porta para um POST forjado).
    if (!forma || forma.nome.toLowerCase().includes("crédito")) return falha("Forma de recebimento inválida.");

    const { error } = await supabase.from("receitas_fixas").insert({
      household_id: ctx.householdId,
      member_id: ctx.memberId, // vem do contexto, nunca do formulário
      descricao,
      valor,
      dia_recebimento: dia,
      categoria_id: categoriaId,
      forma_pagamento_id: formaPagamentoId,
    });
    if (error) {
      if (ausenteNoBanco(error)) return falha("Receitas fixas ainda não estão disponíveis: falta aplicar a migração 0031.");
      return falha(msgErro(error, "Não foi possível criar a receita fixa."));
    }
    // A janela deste mês pode já ter começado, e o lançamento automático do dia já rodou: entra agora, não amanhã.
    // Falhar aqui não desfaz o cadastro (a próxima abertura do app tenta de novo).
    await lancarReceitasFixasSozinhas();
    revalidar();
    return OK;
  });
}

// Parar de lançar. Os lançamentos que já existem ficam (são histórico).
export async function excluirReceitaFixa(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Receita fixa inválida.");
    const { error } = await supabase.from("receitas_fixas").delete().eq("id", id).eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir a receita fixa."));
    revalidar();
    return OK;
  });
}

// Chamada pelo próprio app ao abrir (junto dos fixos de despesa). A receita entra "A receber" (nunca "Recebida": o app
// não sabe se o dinheiro caiu) na janela [vencimento − 7 dias, vencimento], que atravessa a virada do mês: o salário do
// dia 1 entra no fim do mês anterior, na competência do mês seguinte. Passou do vencimento sem o app ter aberto?
// Não entra sozinha. Idempotente: `ultima_competencia` lembra o mês (inclusive se a pessoa excluir o lançamento) e o
// índice (receita_fixa_id, data) barra a corrida entre dois aparelhos (23505 = já existe).
// Antes da 0031 a tabela não existe: nada a fazer, sem erro.
export async function lancarReceitasFixasSozinhas(): Promise<{ lancados: number; erro: boolean }> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { lancados: 0, erro: false };
  const supabase = await createClient();

  const hoje = hojeSP();
  const [ano, mes] = hoje.split("-").map(Number);
  const seguinte = somarMeses({ mes, ano }, 1);
  const { inicio } = rangeDoMes(mes, ano);
  const { fimExclusivo } = rangeDoMes(seguinte.mes, seguinte.ano);

  const [resFixas, resDoMes] = await Promise.all([
    supabase.from("receitas_fixas").select("*").eq("household_id", ctx.householdId).eq("ativo", true).returns<ReceitaFixa[]>(),
    // Todas as receitas dos dois meses: uma "Salário" lançada à mão também cobre a receita fixa.
    supabase
      .from("lancamentos")
      .select("receita_fixa_id, descricao, categoria_id, valor, data")
      .eq("household_id", ctx.householdId)
      .eq("tipo", "Receita")
      .gte("data", inicio)
      .lt("data", fimExclusivo)
      .returns<{ receita_fixa_id: string | null; descricao: string; categoria_id: string; valor: number; data: string }[]>(),
  ]);
  if (ausenteNoBanco(resFixas.error)) return { lancados: 0, erro: false };
  if (resFixas.error || resDoMes.error) return { lancados: 0, erro: true };

  const fixas = (resFixas.data ?? []).filter((f) => f.member_id === ctx.memberId);
  const cobertas = (competencia: string) =>
    fixosJaCobertos(
      fixas,
      (resDoMes.data ?? [])
        .filter((l) => l.data.startsWith(competencia))
        .map((l) => ({ ...l, recorrente_id: l.receita_fixa_id })),
    );
  const paraLancar = fixas.flatMap((f) => {
    const data = vencimentoNaJanela(f.dia_recebimento, undefined, hoje);
    if (!data) return [];
    const competencia = data.slice(0, 7);
    return f.ultima_competencia !== competencia && !cobertas(competencia).has(f.id) ? [{ f, data, competencia }] : [];
  });

  let lancados = 0;
  let erro = false;
  const resultados = await Promise.all(
    paraLancar.map(async ({ f, data, competencia }) => {
      const { error } = await supabase.from("lancamentos").insert({
        household_id: ctx.householdId,
        data,
        descricao: f.descricao,
        categoria_id: f.categoria_id,
        forma_pagamento_id: f.forma_pagamento_id,
        tipo: "Receita",
        resp_type: "member",
        resp_member_id: ctx.memberId,
        split_pct: null,
        valor: f.valor,
        data_pagamento: data,
        status_pagamento: "A Pagar",
        receita_fixa_id: f.id,
        created_by: ctx.userId,
      });
      // 23505: outro aparelho já lançou (não é falha, mas também não é um lançamento nosso).
      if (error && error.code !== "23505") return { f, competencia, ok: false, novo: false };
      return { f, competencia, ok: true, novo: !error };
    }),
  );
  for (const r of resultados) {
    if (r.novo) lancados += 1;
    if (!r.ok) erro = true;
  }
  // O mês fica lembrado só para o que deu certo; o que falhou tenta de novo na próxima abertura. Sem o lembrete, o
  // índice ainda barra a repetição, mas uma exclusão voltaria a ser lançada: conta como erro.
  const lembretes = await Promise.all(
    resultados
      .filter((r) => r.ok)
      .map((r) =>
        supabase
          .from("receitas_fixas")
          .update({ ultima_competencia: r.competencia })
          .eq("id", r.f.id)
          .eq("household_id", ctx.householdId),
      ),
  );
  if (lembretes.some((l) => l.error)) erro = true;
  if (lancados > 0) revalidar();
  return { lancados, erro };
}
