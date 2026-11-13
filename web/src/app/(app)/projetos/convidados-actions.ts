"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, revalidarProjetos, type ActionResult } from "@/lib/actions";
import { ausenteNoBanco } from "@/lib/consulta";
import { sugerirDistribuicaoOrcamento, type StatusConvidado } from "@/lib/convidados";
import { msgErro } from "@/lib/erros";
import { ehUuid, numero, opcional, texto } from "@/lib/form";

const STATUS_VALIDOS: readonly StatusConvidado[] = ["pendente", "confirmado", "recusado"];

function ehStatusConvidado(v: string): v is StatusConvidado {
  return (STATUS_VALIDOS as readonly string[]).includes(v);
}

export async function adicionarGrupoConvidados(projetoId: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(projetoId)) return falha("Projeto inválido.");

    const groupName = texto(formData, "group_name");
    const side = texto(formData, "side") || "Comum";
    const adults = Math.trunc(numero(formData, "adults"));
    const children = Math.trunc(numero(formData, "children"));
    const statusRaw = texto(formData, "status") || "pendente";
    const dietaryNotes = opcional(formData, "dietary_notes");

    if (!groupName) return falha("Informe o nome da família ou grupo de convidados.");
    if (groupName.length > 100) return falha("O nome do grupo pode ter até 100 caracteres.");
    if (side.length > 40) return falha("A origem pode ter até 40 caracteres.");
    if ((dietaryNotes?.length ?? 0) > 200) return falha("As observações podem ter até 200 caracteres.");
    if (!Number.isFinite(adults) || adults < 0 || adults > 50) return falha("Número de adultos inválido.");
    if (!Number.isFinite(children) || children < 0 || children > 50) return falha("Número de crianças inválido.");
    if (adults + children <= 0) return falha("O grupo precisa ter pelo menos 1 pessoa.");
    if (!ehStatusConvidado(statusRaw)) return falha("Status de confirmação inválido.");

    const { error } = await supabase.from("wedding_guests").insert({
      household_id: ctx.householdId,
      projeto_id: projetoId,
      group_name: groupName,
      side,
      adults,
      children,
      status: statusRaw,
      dietary_notes: dietaryNotes,
      created_by: ctx.userId,
    });

    if (error) {
      if (ausenteNoBanco(error)) {
        return falha("Falta aplicar a migration 0025 no banco para gerenciar a lista de convidados.");
      }
      return falha(msgErro(error, "Não foi possível adicionar o grupo de convidados."));
    }

    revalidarProjetos();
    revalidatePath(`/projetos/${projetoId}`);
    return OK;
  });
}

export async function alternarStatusConvidado(
  id: string,
  projetoId: string,
  novoStatus: StatusConvidado,
): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id) || !ehUuid(projetoId)) return falha("Registro inválido.");
    if (!ehStatusConvidado(novoStatus)) return falha("Status inválido.");

    const { error } = await supabase
      .from("wedding_guests")
      .update({ status: novoStatus })
      .eq("id", id)
      .eq("projeto_id", projetoId)
      .eq("household_id", ctx.householdId);

    if (error) {
      return falha(msgErro(error, "Não foi possível atualizar a confirmação do grupo."));
    }

    revalidarProjetos();
    revalidatePath(`/projetos/${projetoId}`);
    return OK;
  });
}

export async function excluirGrupoConvidados(id: string, projetoId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id) || !ehUuid(projetoId)) return falha("Registro inválido.");

    const { error } = await supabase
      .from("wedding_guests")
      .delete()
      .eq("id", id)
      .eq("projeto_id", projetoId)
      .eq("household_id", ctx.householdId);

    if (error) {
      return falha(msgErro(error, "Não foi possível remover o grupo de convidados."));
    }

    revalidarProjetos();
    revalidatePath(`/projetos/${projetoId}`);
    return OK;
  });
}

// Lei de Tesler (L14): distribui o orçamento total do projeto entre as etapas zeradas em 1 toque.
export async function distribuirOrcamentoAutomatico(projetoId: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(projetoId)) return falha("Projeto inválido.");

    const [{ data: projeto, error: erroProj }, { data: etapas, error: erroEtapas }] = await Promise.all([
      supabase
        .from("projetos")
        .select("orcamento_total")
        .eq("id", projetoId)
        .eq("household_id", ctx.householdId)
        .maybeSingle<{ orcamento_total: number }>(),
      supabase
        .from("projeto_etapas")
        .select("id, nome, orcado")
        .eq("projeto_id", projetoId)
        .eq("household_id", ctx.householdId)
        .order("prazo")
        .order("created_at")
        .returns<{ id: string; nome: string; orcado: number }[]>(),
    ]);

    if (erroProj || erroEtapas) return falha("Não foi possível ler as etapas do projeto.");
    if (!projeto) return falha("Projeto não encontrado.");
    if (!(projeto.orcamento_total > 0)) return falha("Defina o orçamento total do projeto antes de distribuir.");
    if (!etapas || etapas.length === 0) return falha("Crie ou aplique um modelo de etapas antes de distribuir.");

    const distribuidas = sugerirDistribuicaoOrcamento(Number(projeto.orcamento_total), etapas);

    // Só as etapas cujo valor muda, todas de uma vez (em fila, cada uma esperava a anterior).
    const mudaram = distribuidas.filter((etapa) => etapas.find((e) => e.id === etapa.id)?.orcado !== etapa.orcado);
    const resultados = await Promise.all(
      mudaram.map((etapa) =>
        supabase
          .from("projeto_etapas")
          .update({ orcado: etapa.orcado })
          .eq("id", etapa.id)
          .eq("projeto_id", projetoId)
          .eq("household_id", ctx.householdId),
      ),
    );
    const erro = resultados.find((r) => r.error)?.error;
    if (erro) return falha(msgErro(erro, "Não foi possível atualizar o orçamento das etapas."));

    revalidarProjetos();
    revalidatePath(`/projetos/${projetoId}`);
    return OK;
  });
}
