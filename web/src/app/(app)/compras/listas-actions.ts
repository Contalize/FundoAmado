"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { ultimaCompra } from "@/lib/compras";
import { msgErro } from "@/lib/erros";
import { ehUuid } from "@/lib/form";
import { ausenteNoBanco } from "@/lib/consulta";
import { lerDadosDaLista, MAX_PARTICIPANTES, montarParticipantes, nomeDaCopia, type Participante } from "@/lib/listas";
import { gravarParticipantes } from "@/lib/listas-db";
import type { ItemCompra, ListaCompras } from "@/lib/supabase/types";

// Opções de uma lista: tipo, data, orçamento e quem participa. Tipo, data e orçamento só quem criou muda (o banco
// limita o UPDATE ao criador, 0030); os participantes, quem vê a lista.
export async function salvarOpcoesDaLista(listaId: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const participantes = montarParticipantes(
      formData.getAll("p_membro").map(String),
      formData.getAll("p_nome").map(String),
      ctx.members.map((m) => ({ id: m.id, nome: m.profiles?.display_name ?? "Alguém" })),
    );
    if (!participantes) return falha("Pessoa inválida.");

    // "tipo" só vem no formulário de quem criou a lista.
    if (formData.has("tipo")) {
      const lido = lerDadosDaLista(formData);
      if ("erro" in lido) return falha(lido.erro);
      const { data, error } = await supabase
        .from("listas_compras")
        .update({ tipo: "rotina", data_evento: null, orcamento: null, ...lido.campos })
        .eq("id", listaId)
        .eq("household_id", ctx.householdId)
        .select("id");
      if (error) return falha(msgErro(error, "Não foi possível salvar a lista."));
      if (!data?.length) return falha("Só quem criou a lista muda estas opções.");
    }

    // O peso de quem já estava (divisão por partes) não volta a 1 ao salvar as opções.
    const { data: atuais } = await supabase
      .from("lista_participantes")
      .select("nome, partes")
      .eq("household_id", ctx.householdId)
      .eq("lista_id", listaId)
      .returns<Pick<Participante, "nome" | "partes">[]>();
    const peso = new Map((atuais ?? []).map((p) => [p.nome.toLocaleLowerCase("pt-BR"), p.partes]));
    const erro = await gravarParticipantes(
      supabase,
      ctx,
      listaId,
      participantes.map((p) => ({ ...p, partes: peso.get(p.nome.toLocaleLowerCase("pt-BR")) ?? 1 })),
    );
    if (erro) return falha(msgErro(erro, "Não foi possível salvar os participantes."));
    revalidatePath("/compras");
    return OK;
  });
}

// Cópia da lista: mesmos itens (todos a comprar), participantes, orçamento e quem vê. Lista já fechada (sem item)
// copia os da última compra: é o "modelo" do mercado do mês.
export async function duplicarLista(listaId: string): Promise<ActionResult & { id?: string }> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const falhou = "Não foi possível duplicar a lista.";
    const { data: listas, error: erroListas } = await supabase
      .from("listas_compras")
      .select("*")
      .eq("household_id", ctx.householdId)
      .returns<ListaCompras[]>();
    if (erroListas) return falha(msgErro(erroListas, falhou));
    const origem = listas?.find((l) => l.id === listaId);
    if (!origem) return falha("Lista inválida.");

    const [resItens, resAntigos, resPessoas] = await Promise.all([
      supabase
        .from("itens_compra")
        .select("*")
        .eq("household_id", ctx.householdId)
        .eq("lista_id", listaId)
        .is("arquivado_em", null)
        .order("created_at")
        .limit(500)
        .returns<ItemCompra[]>(),
      // Os mais recentes primeiro: a última compra não pode ficar fora do corte.
      supabase
        .from("itens_compra")
        .select("*")
        .eq("household_id", ctx.householdId)
        .eq("lista_id", listaId)
        .not("arquivado_em", "is", null)
        .order("arquivado_em", { ascending: false })
        .limit(500)
        .returns<ItemCompra[]>(),
      supabase
        .from("lista_participantes")
        .select("membro_id, nome, partes")
        .eq("household_id", ctx.householdId)
        .eq("lista_id", listaId)
        .returns<Participante[]>(),
    ]);
    const erroLeitura = resItens.error ?? resAntigos.error;
    if (erroLeitura) return falha(msgErro(erroLeitura, falhou));

    // Lista restrita continua restrita: quem copia vira o criador, e o criador antigo segue vendo.
    const antigo = ctx.members.find((m) => m.user_id === origem.created_by)?.id;
    const comQuem = origem.compartilhada_com
      ? [...new Set([...origem.compartilhada_com, ...(antigo ? [antigo] : [])])].filter((id) => id !== ctx.memberId)
      : null;
    const { data: nova, error } = await supabase
      .from("listas_compras")
      .insert({
        household_id: ctx.householdId,
        nome: nomeDaCopia(origem.nome, (listas ?? []).map((l) => l.nome)),
        created_by: ctx.userId,
        compartilhada_com: comQuem,
        ...(origem.tipo === "evento" ? { tipo: "evento" } : {}),
        ...(origem.orcamento ? { orcamento: origem.orcamento } : {}),
      })
      .select("id")
      .returns<{ id: string }[]>();
    const id = nova?.[0]?.id;
    if (error || !id) return falha(error ? msgErro(error, falhou) : falhou);

    const ativos = resItens.data ?? [];
    const itens = ativos.length ? ativos : ultimaCompra(resAntigos.data ?? []);
    const [erroItens, erroPessoas] = await Promise.all([
      itens.length
        ? supabase
            .from("itens_compra")
            .insert(
              itens.map((i) => ({
                household_id: ctx.householdId,
                lista_id: id,
                nome: i.nome,
                quantidade: i.quantidade,
                secao: i.secao,
                created_by: ctx.userId,
                preco: i.preco ?? null,
                ...(i.obs ? { obs: i.obs } : {}),
                ...(i.pack_size != null ? { pack_size: i.pack_size, pack_unit: i.pack_unit, pack_count: i.pack_count } : {}),
              })),
            )
            .then((r) => r.error)
        : null,
      resPessoas.data?.length ? gravarParticipantes(supabase, ctx, id, resPessoas.data) : null,
    ]);
    revalidatePath("/compras");
    return { ...OK, id, error: erroItens || erroPessoas ? "A lista foi copiada pela metade: confira os itens." : null };
  });
}

export interface LinhaDoRateio {
  membro_id: string | null;
  nome: string;
  devido: number;
  pago: number;
}

// Guarda quem participa da lista e, se a compra já virou gasto, o rateio (quanto é de cada um e quanto pagou). O
// banco confere que as somas fecham o valor do gasto e troca o conjunto inteiro: repetir não duplica (0040).
// É registro: não muda saldo, orçamento nem a Divisão da casa.
export async function salvarDivisao(
  listaId: string,
  dados: { pessoas: Participante[]; lancamentoId?: string; rateio?: LinhaDoRateio[] },
): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(listaId)) return falha("Lista inválida.");
    const daFamilia = new Set(ctx.members.map((m) => m.id));
    const nomeValido = (n: unknown) => typeof n === "string" && n.trim().length >= 1 && n.length <= 40;
    const membroValido = (id: unknown) => id === null || (typeof id === "string" && daFamilia.has(id));
    const valorValido = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1_000_000;

    const pessoas = dados?.pessoas;
    if (
      !Array.isArray(pessoas) ||
      pessoas.length > MAX_PARTICIPANTES ||
      pessoas.some(
        (p) => !nomeValido(p?.nome) || !membroValido(p.membro_id) || !Number.isInteger(p.partes) || p.partes < 1 || p.partes > 20,
      )
    ) {
      return falha("Pessoas inválidas.");
    }
    const erroPessoas = await gravarParticipantes(supabase, ctx, listaId, pessoas);
    if (erroPessoas && !ausenteNoBanco(erroPessoas)) {
      return falha(msgErro(erroPessoas, "Não foi possível salvar os participantes."));
    }

    if (dados.lancamentoId !== undefined) {
      const rateio = dados.rateio;
      if (
        !ehUuid(dados.lancamentoId) ||
        !Array.isArray(rateio) ||
        rateio.length < 1 ||
        rateio.length > MAX_PARTICIPANTES ||
        rateio.some((l) => !nomeValido(l?.nome) || !membroValido(l.membro_id) || !valorValido(l.devido) || !valorValido(l.pago))
      ) {
        return falha("Divisão inválida.");
      }
      const { error } = await supabase.rpc("dividir_compra", {
        p_lista: listaId,
        p_lancamento: dados.lancamentoId,
        p_partes: rateio.map((l) => ({ membro_id: l.membro_id, nome: l.nome, devido: l.devido, pago: l.pago })),
      });
      if (error) return falha(msgErro(error, "Não foi possível salvar a divisão."));
    }
    revalidatePath("/compras");
    return OK;
  });
}
