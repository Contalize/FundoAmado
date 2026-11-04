"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { HouseholdContext } from "@/lib/household";
import { comContexto, falha, OK, revalidarProjetos, type ActionResult } from "@/lib/actions";
import { msgErro } from "@/lib/erros";
import { ehUuid, numero, opcional, texto } from "@/lib/form";
import { dataNaFaixa } from "@/lib/lancamentos";
import { hojeSP } from "@/lib/periodo";
import { planoDePagamento } from "@/lib/projetos";

// Data opcional do formulário: vazia = sem data; fora de 2000–2100 (ou "infinity", que o Postgres aceita) barra a
// ação. Sem isso o cartão mostraria "O prazo passou em undefined/infinity".
const DATA_INVALIDA = "Informe uma data entre os anos 2000 e 2100.";
function dataOpcional(formData: FormData, campo: string): string | null | undefined {
  const valor = opcional(formData, campo);
  if (valor === null) return null;
  return dataNaFaixa(valor) ? valor : undefined;
}

// "eu" → o próprio usuário é o dono (ctx.memberId, nunca um id do form); "casal" → os dois.
// Qualquer outro valor é inválido: o padrão nunca pode ser o mais aberto (Casal).
function lerEscopo(formData: FormData, ctx: HouseholdContext) {
  const escopo = texto(formData, "escopo");
  if (escopo === "eu") return { resp_type: "member" as const, resp_member_id: ctx.memberId };
  if (escopo === "casal") return { resp_type: "casal" as const, resp_member_id: null };
  return null;
}

// ── Projetos ────────────────────────────────────────────────────
export async function criarProjeto(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const nome = texto(formData, "nome");
    const orcamento = numero(formData, "orcamento");
    const escopo = lerEscopo(formData, ctx);
    if (!nome) return falha("Informe o nome do projeto.");
    if (!Number.isFinite(orcamento) || orcamento < 0) return falha("Orçamento inválido.");
    if (!escopo) return falha("Responsável inválido.");
    const dataLimite = dataOpcional(formData, "dataLimite");
    if (dataLimite === undefined) return falha(DATA_INVALIDA);

    const { error } = await supabase.from("projetos").insert({
      household_id: ctx.householdId,
      nome,
      icone: texto(formData, "icone") || "📁",
      orcamento_total: orcamento,
      data_limite: dataLimite,
      created_by: ctx.userId,
      ...escopo,
    });
    if (error) return falha(msgErro(error, "Não foi possível criar o projeto."));
    revalidarProjetos();
    return OK;
  });
}

// O escopo (Casal/individual) não muda depois de criado (trigger da 0004).
export async function editarProjeto(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const nome = texto(formData, "nome");
    const orcamento = numero(formData, "orcamento");
    const status = texto(formData, "status");
    if (!nome) return falha("Informe o nome do projeto.");
    if (!Number.isFinite(orcamento) || orcamento < 0) return falha("Orçamento inválido.");
    if (status !== "Ativo" && status !== "Concluído") return falha("Status inválido.");
    const dataLimite = dataOpcional(formData, "dataLimite");
    if (dataLimite === undefined) return falha(DATA_INVALIDA);

    const { error } = await supabase
      .from("projetos")
      .update({
        nome,
        icone: texto(formData, "icone") || "📁",
        orcamento_total: orcamento,
        data_limite: dataLimite,
        status,
      })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível salvar o projeto."));
    revalidarProjetos();
    return OK;
  });
}

// Concluir tira o projeto da lista de ativos (e do aviso de prazo); volta pelo status em "Editar projeto".
export async function concluirProjeto(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Projeto inválido.");
    const { error } = await supabase
      .from("projetos")
      .update({ status: "Concluído" })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível concluir o projeto."));
    revalidarProjetos();
    revalidatePath("/dashboard");
    return OK;
  });
}

// Prorrogar = nova data limite de hoje em diante (uma data já passada deixaria o prazo vencido de novo).
export async function prorrogarPrazo(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Projeto inválido.");
    const data = texto(formData, "dataLimite");
    if (!dataNaFaixa(data)) return falha(DATA_INVALIDA);
    if (data < hojeSP()) return falha("Escolha hoje ou uma data mais à frente.");
    const { error } = await supabase
      .from("projetos")
      .update({ data_limite: data })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível prorrogar o prazo."));
    revalidarProjetos();
    revalidatePath("/dashboard");
    return OK;
  });
}

// Etapas e cotações saem em cascata; lançamentos e metas ligados ficam, sem o vínculo.
// Excluir fica dentro do projeto: depois dele a página do projeto não existe mais, então volta para a lista.
export async function excluirProjeto(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Projeto inválido.");
    const { error } = await supabase
      .from("projetos")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir o projeto."));
    revalidarProjetos();
    revalidatePath("/lancamentos");
    revalidatePath("/dashboard");
    redirect("/projetos");
  });
}

// ── Etapas ──────────────────────────────────────────────────────
export async function criarEtapa(projetoId: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const nome = texto(formData, "nome");
    const orcado = numero(formData, "orcado");
    if (!nome) return falha("Informe o nome da etapa.");
    if (!Number.isFinite(orcado) || orcado < 0) return falha("Valor orçado inválido.");
    const prazo = dataOpcional(formData, "prazo");
    if (prazo === undefined) return falha(DATA_INVALIDA);

    const { error } = await supabase.from("projeto_etapas").insert({
      household_id: ctx.householdId,
      projeto_id: projetoId,
      nome,
      orcado,
      prazo,
    });
    if (error) return falha(msgErro(error, "Não foi possível criar a etapa."));
    revalidarProjetos();
    return OK;
  });
}

export async function atualizarEtapa(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const pct = Math.round(numero(formData, "pct"));
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      return falha("O andamento deve ficar entre 0% e 100%.");
    }

    const { error } = await supabase
      .from("projeto_etapas")
      .update({ pct_fisico: pct })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível atualizar o andamento da etapa."));
    revalidarProjetos();
    return OK;
  });
}

export async function excluirEtapa(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const { error } = await supabase
      .from("projeto_etapas")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir a etapa."));
    revalidarProjetos();
    return OK;
  });
}

// ── Fornecedores (cotações) ─────────────────────────────────────
export async function criarFornecedor(projetoId: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const item = texto(formData, "item");
    const fornecedor = texto(formData, "fornecedor");
    const valor = numero(formData, "valor");
    if (!item || !fornecedor) return falha("Informe o item e o fornecedor.");
    if (!(valor > 0)) return falha("Valor inválido.");

    const { error } = await supabase.from("projeto_fornecedores").insert({
      household_id: ctx.householdId,
      projeto_id: projetoId,
      item,
      fornecedor,
      valor,
    });
    if (error) return falha(msgErro(error, "Não foi possível salvar a cotação."));
    revalidarProjetos();
    return OK;
  });
}

// Escolher a cotação = os pagamentos "A Pagar" (sinal + parcelas), a tarefa de acompanhamento, esta Aprovada e as
// outras do item Recusadas, numa transação só (RPC da 0021, que tem as travas). O formulário só diz como pagar: o
// total vem da cotação lida aqui e o plano é refeito no servidor, nunca aceito pronto do navegador.
export async function escolherCotacao(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const categoriaId = texto(formData, "categoriaId");
    const formaId = texto(formData, "formaId");
    const etapaId = opcional(formData, "etapaId"); // vazio = sem etapa
    if (!ehUuid(id)) return falha("Cotação inválida.");
    if (!ehUuid(categoriaId)) return falha("Escolha a categoria.");
    if (!ehUuid(formaId)) return falha("Escolha a forma de pagamento.");
    if (etapaId !== null && !ehUuid(etapaId)) return falha("Etapa inválida.");

    const { data: cotacao, error: erroLeitura } = await supabase
      .from("projeto_fornecedores")
      .select("valor")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{ valor: number }>();
    if (erroLeitura) return falha("Não foi possível escolher a cotação.");
    if (!cotacao) return falha("Cotação não encontrada.");

    const plano = planoDePagamento({
      total: Number(cotacao.valor),
      sinal: numero(formData, "sinal"),
      dataSinal: opcional(formData, "dataSinal"),
      parcelas: numero(formData, "parcelas"),
      primeiroVencimento: texto(formData, "primeiroVencimento"),
    });
    if (!plano.ok) return falha(plano.erro);

    const { error } = await supabase.rpc("escolher_cotacao", {
      p_id: id,
      p_household_id: ctx.householdId,
      p_categoria_id: categoriaId,
      p_forma_id: formaId,
      p_etapa_id: etapaId,
      p_parcelas: plano.parcelas,
    });
    if (error) return falha(msgErro(error, "Não foi possível escolher a cotação."));
    revalidarGastoDaCotacao();
    return OK;
  });
}

// Desfazer apaga só o que não aconteceu (parcelas a pagar sem comprovante e a tarefa não concluída); o pago fica
// no projeto e as cotações do item voltam a Pendente. Parcela com comprovante fica: a página avisa o que fazer.
export async function desfazerEscolha(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Cotação inválida.");
    const { error } = await supabase.rpc("desfazer_escolha", { p_id: id, p_household_id: ctx.householdId });
    if (error) return falha(msgErro(error, "Não foi possível desfazer a escolha."));
    revalidarGastoDaCotacao();
    return OK;
  });
}

// As parcelas da cotação entram no Extrato, no Início e no gasto do projeto.
function revalidarGastoDaCotacao() {
  revalidarProjetos();
  revalidatePath("/lancamentos");
  revalidatePath("/dashboard");
}

export async function excluirFornecedor(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Cotação inválida.");
    // Cotação que virou gasto (0021) não sai: as parcelas ficariam soltas e o item aceitaria outra escolha, com o
    // compromisso em dobro. Só a tela escondia o botão; uma tela antiga do outro ainda o tinha. Antes da 0021 a
    // coluna não existe (42703) e nenhuma cotação virou gasto.
    const { data: gasto, error: erroGasto } = await supabase
      .from("lancamentos")
      .select("id")
      .eq("household_id", ctx.householdId)
      .eq("cotacao_id", id)
      .limit(1);
    if (erroGasto && erroGasto.code !== "42703") return falha(msgErro(erroGasto, "Não foi possível excluir a cotação."));
    if (gasto?.length) return falha("Esta cotação já virou gasto: desfaça a escolha antes de excluir.");

    const { error } = await supabase
      .from("projeto_fornecedores")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir a cotação."));
    revalidarProjetos();
    return OK;
  });
}

// ── Metas (valor guardado editado à mão) ────────────────────────

// Meta aparece em Planejar (aba Metas), no Início e, se tiver projeto, em Projetos.
function revalidarMetas() {
  revalidarProjetos();
  revalidatePath("/orcamento");
  revalidatePath("/dashboard");
}

export async function criarMeta(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const titulo = texto(formData, "titulo");
    const alvo = numero(formData, "valorAlvo");
    const atual = numero(formData, "valorAtual");
    const escopo = lerEscopo(formData, ctx);
    if (!titulo) return falha("Informe o título da meta.");
    if (!(alvo > 0)) return falha("O valor alvo deve ser maior que zero.");
    if (!Number.isFinite(atual) || atual < 0) return falha("Valor guardado inválido.");
    if (!escopo) return falha("Responsável inválido.");
    const dataAlvo = dataOpcional(formData, "dataAlvo");
    if (dataAlvo === undefined) return falha(DATA_INVALIDA);

    const { error } = await supabase.from("metas").insert({
      household_id: ctx.householdId,
      titulo,
      icone: texto(formData, "icone") || "🎯",
      valor_alvo: alvo,
      valor_atual: atual,
      data_alvo: dataAlvo,
      projeto_id: opcional(formData, "projetoId"),
      created_by: ctx.userId,
      ...escopo,
    });
    if (error) return falha(msgErro(error, "Não foi possível criar a meta."));
    revalidarMetas();
    return OK;
  });
}

export async function atualizarMeta(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const atual = numero(formData, "valorAtual");
    if (!Number.isFinite(atual) || atual < 0) return falha("Valor guardado inválido.");

    const { error } = await supabase
      .from("metas")
      .update({ valor_atual: atual })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível atualizar a meta."));
    revalidarMetas();
    return OK;
  });
}

export async function excluirMeta(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const { error } = await supabase
      .from("metas")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir a meta."));
    revalidarMetas();
    return OK;
  });
}
