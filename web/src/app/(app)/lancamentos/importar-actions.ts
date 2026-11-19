"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { todasAsLinhas } from "@/lib/consulta";
import { msgErro } from "@/lib/erros";
import { ehUuid, VALOR_MAXIMO } from "@/lib/form";
import { categoriaServeTipo } from "@/lib/lancamentos";
import {
  MAX_DESCRICAO,
  MAX_LINHAS,
  parseData,
  type EntradaImportacao,
  type ResultadoImportacao,
} from "@/lib/importar";

const TAMANHO_DO_LOTE = 200;
const SEM_A_MIGRATION = "A importação ainda não está disponível neste banco (falta a migration 0015).";
// Coluna ou tabela que ainda não existe (0015 não aplicada): PostgREST PGRST204/PGRST205 ou Postgres 42703/42P01.
const ausente = (code: string) => ["PGRST204", "PGRST205", "42703", "42P01"].includes(code);

export interface LancamentoManual {
  data: string;
  valor: number;
  tipo: string;
}

// Das linhas do extrato, quais ESTE usuário já importou (mesma chave) no período: a prévia desmarca essas. É por
// quem importou, como a restrição do banco (0015): as importações da outra pessoa não entram na conta. Só devolve
// chaves; não é um jeito de ler lançamentos.
export async function chavesJaImportadas(
  de: string,
  ate: string,
): Promise<{ error: string | null; chaves: string[]; manuais: LancamentoManual[] }> {
  const resultado = await comContexto(async (ctx, supabase) => {
    const inicio = typeof de === "string" ? parseData(de) : null;
    const fim = typeof ate === "string" ? parseData(ate) : null;
    if (!inicio || !fim || inicio > fim) return falha("Período inválido.");
    try {
      const linhas = await todasAsLinhas<{ import_chave: string }>((a, b) =>
        supabase
          .from("lancamentos")
          .select("import_chave")
          .eq("household_id", ctx.householdId)
          .eq("created_by", ctx.userId)
          .not("import_chave", "is", null)
          .gte("data", inicio)
          .lte("data", fim)
          .order("data")
          .order("id")
          .range(a, b)
          .returns<{ import_chave: string }[]>(),
      );
      // Lançamentos da família sem chave (digitados à mão): só (data, valor, tipo), para a prévia avisar de possível
      // duplicata. Não é por usuário: o que a outra pessoa digitou também é o mesmo gasto.
      const manuais = await todasAsLinhas<LancamentoManual>((a, b) =>
        supabase
          .from("lancamentos")
          .select("data, valor, tipo")
          .eq("household_id", ctx.householdId)
          .is("import_chave", null)
          .gte("data", inicio)
          .lte("data", fim)
          .order("data")
          .order("id")
          .range(a, b)
          .returns<LancamentoManual[]>(),
      );
      return { error: null, chaves: linhas.map((l) => l.import_chave), manuais } as ActionResult & {
        chaves: string[];
        manuais: LancamentoManual[];
      };
    } catch (e) {
      const code = (e as { code?: string }).code ?? "";
      return falha(ausente(code) || /import_chave/.test(String(e)) ? SEM_A_MIGRATION : "Não foi possível conferir o que já foi importado.");
    }
  });
  const extra = resultado as ActionResult & { chaves?: string[]; manuais?: LancamentoManual[] };
  return { error: resultado.error, chaves: extra.chaves ?? [], manuais: extra.manuais ?? [] };
}

// Grava as linhas escolhidas na prévia. O navegador não é confiável: tudo é conferido aqui (formato, tamanhos,
// categoria e forma da família, tipo da categoria). Linhas que já existem (mesma chave) não entram de novo.
export async function importarLancamentos(entrada: EntradaImportacao): Promise<ResultadoImportacao> {
  const resultado = await comContexto(async (ctx, supabase): Promise<ActionResult & Partial<ResultadoImportacao>> => {
    const linhas = entrada?.linhas;
    if (!Array.isArray(linhas) || linhas.length === 0) return falha("Não há lançamentos para importar.");
    if (linhas.length > MAX_LINHAS) return falha(`Importe até ${MAX_LINHAS} lançamentos por vez.`);
    if (!ehUuid(entrada.formaPagamentoId)) return falha("Escolha a forma de pagamento.");
    if (entrada.respType !== "casal" && entrada.respType !== "eu") return falha("Responsável inválido.");

    for (const l of linhas) {
      const dataOk = typeof l?.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(l.data) && parseData(l.data) === l.data;
      const descricaoOk = typeof l?.descricao === "string" && l.descricao.trim().length >= 1 && l.descricao.length <= MAX_DESCRICAO;
      // Em centavos exatos: 0,004 arredondaria para 0,00 e o banco recusaria o lote já na metade.
      const valorOk =
        typeof l?.valor === "number" && Number.isFinite(l.valor) && l.valor >= 0.01 && l.valor < VALOR_MAXIMO && Math.round(l.valor * 100) / 100 === l.valor;
      const chaveOk = typeof l?.chave === "string" && l.chave.length >= 1 && l.chave.length <= 200;
      if (!dataOk || !descricaoOk || !valorOk || !chaveOk || (l.tipo !== "Despesa" && l.tipo !== "Receita") || !ehUuid(l.categoriaId)) {
        return falha("Há lançamentos inválidos no arquivo. Leia o extrato de novo.");
      }
    }
    if (new Set(linhas.map((l) => l.chave)).size !== linhas.length) return falha("O arquivo tem linhas repetidas. Leia o extrato de novo.");

    const categoriaIds = [...new Set(linhas.map((l) => l.categoriaId))];
    const [{ data: categorias, error: erroCategorias }, { data: forma, error: erroForma }] = await Promise.all([
      supabase
        .from("categorias")
        .select("id, nivel1")
        .eq("household_id", ctx.householdId)
        .in("id", categoriaIds)
        .returns<{ id: string; nivel1: string }[]>(),
      supabase
        .from("formas_pagamento")
        .select("id")
        .eq("id", entrada.formaPagamentoId)
        .eq("household_id", ctx.householdId)
        .maybeSingle<{ id: string }>(),
    ]);
    if (erroCategorias || erroForma) return falha("Não foi possível conferir as categorias.");
    if (!forma) return falha("Forma de pagamento inválida.");
    const nivelDaCategoria = new Map((categorias ?? []).map((c) => [c.id, c.nivel1]));
    for (const l of linhas) {
      const nivel = nivelDaCategoria.get(l.categoriaId);
      if (nivel === undefined) return falha("Categoria inválida.");
      if (!categoriaServeTipo(nivel, l.tipo)) return falha("Há uma categoria que não serve para o tipo do lançamento. Revise a prévia.");
    }

    const individual = entrada.respType === "eu";
    const importId = crypto.randomUUID();
    const base = {
      household_id: ctx.householdId,
      forma_pagamento_id: forma.id,
      resp_type: individual ? "member" : "casal",
      resp_member_id: individual ? ctx.memberId : null,
      // Sozinho na família, "casal" é 100% de quem importa (mesma regra do formulário de lançamento).
      split_pct: individual ? null : ctx.members.length > 1 ? 50 : 100,
      status_pagamento: "Pago",
      created_by: ctx.userId,
      import_id: importId,
    };

    let inseridos = 0;
    for (let i = 0; i < linhas.length; i += TAMANHO_DO_LOTE) {
      const lote = linhas.slice(i, i + TAMANHO_DO_LOTE).map((l) => ({
        ...base,
        data: l.data,
        data_pagamento: l.data,
        descricao: l.descricao.trim(),
        categoria_id: l.categoriaId,
        tipo: l.tipo,
        valor: l.valor,
        // Quem importa o extrato é quem pagou (é o extrato dele); troca depois no lançamento.
        pago_por: !individual && l.tipo === "Despesa" ? ctx.memberId : null,
        import_chave: l.chave,
      }));
      // ON CONFLICT DO NOTHING: o que já existe (mesma chave) é pulado e não volta em `data`.
      const { data, error } = await supabase
        .from("lancamentos")
        .upsert(lote, { onConflict: "household_id,created_by,import_chave", ignoreDuplicates: true })
        .select("id");
      if (error) {
        if (ausente(error.code)) return falha(SEM_A_MIGRATION);
        // Lotes anteriores já entraram: devolve o que deu para o usuário poder desfazer.
        return {
          error: `${msgErro(error, "Não foi possível importar tudo.")}${inseridos > 0 ? ` ${inseridos} lançamentos já tinham entrado: desfaça a importação e tente de novo.` : ""}`,
          inseridos,
          importId: inseridos > 0 ? importId : undefined,
        };
      }
      inseridos += data?.length ?? 0;
    }

    revalidatePath("/dashboard");
    revalidatePath("/lancamentos");
    return { error: null, inseridos, ignorados: linhas.length - inseridos, importId: inseridos > 0 ? importId : undefined };
  });
  return resultado as ResultadoImportacao;
}

// Apaga só o que entrou naquele lote e é do próprio usuário. Cada exclusão fica no histórico (0010).
export async function desfazerImportacao(importId: string): Promise<ActionResult & { removidos?: number }> {
  const resultado = await comContexto(async (ctx, supabase): Promise<ActionResult & { removidos?: number }> => {
    if (!ehUuid(importId)) return falha("Importação inválida.");
    // Comprovante anexado depois deixaria o arquivo órfão no Storage (ele só se apaga com o lançamento existindo):
    // nesse caso o desfazer não vale, e as linhas se excluem pelo Extrato, que limpa os arquivos.
    const { data: comAnexo, error: erroAnexo } = await supabase
      .from("lancamentos")
      .select("id")
      .eq("import_id", importId)
      .eq("household_id", ctx.householdId)
      .eq("created_by", ctx.userId)
      .not("anexo_path", "is", null)
      .limit(1);
    if (erroAnexo) return falha(msgErro(erroAnexo, "Não foi possível desfazer a importação."));
    if (comAnexo?.length) return falha("Alguma linha desta importação já tem comprovante. Exclua as linhas pelo Extrato.");

    const { data, error } = await supabase
      .from("lancamentos")
      .delete()
      .eq("import_id", importId)
      .eq("household_id", ctx.householdId)
      .eq("created_by", ctx.userId)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível desfazer a importação."));
    revalidatePath("/dashboard");
    revalidatePath("/lancamentos");
    return { ...OK, removidos: data?.length ?? 0 };
  });
  return resultado;
}
