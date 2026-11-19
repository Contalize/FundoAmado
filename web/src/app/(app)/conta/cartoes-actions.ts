"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { ehUuid, numero, texto } from "@/lib/form";
import { msgErro } from "@/lib/erros";
import { nomeDeCadastro } from "@/lib/cadastros";
import { saldoValido } from "@/lib/contas";
import { diaValido } from "@/lib/cartoes";
import { dataNaFaixa } from "@/lib/lancamentos";

// Cartões aparecem no Início, nos formulários e na tela de faturas: renova o app todo.
function revalidar() {
  revalidatePath("/", "layout");
}

const JA_EXISTE = "Já existe um cartão com esse nome.";
// Update/delete que não achou a linha (outra família, ou já apagado) não é "salvo".
const SUMIU = "Cartão não encontrado. Recarregue a página.";

// Campos comuns a criar e editar. Limite vazio = não informado; os dias são obrigatórios (sem eles não há fatura).
function lerCartao(formData: FormData): { erro: string } | { nome: string; fechamento: number; vencimento: number; limite: number | null } {
  const nome = nomeDeCadastro(texto(formData, "nome"));
  const fechamento = Number(texto(formData, "fechamento"));
  const vencimento = Number(texto(formData, "vencimento"));
  const limiteTexto = texto(formData, "limite");
  const limite = limiteTexto === "" ? null : saldoValido(numero(formData, "limite"));
  if (!nome) return { erro: "Informe o nome (até 60 letras)." };
  if (!diaValido(fechamento)) return { erro: "Informe o dia do fechamento (1 a 31)." };
  if (!diaValido(vencimento)) return { erro: "Informe o dia do vencimento (1 a 31)." };
  if (fechamento === vencimento) return { erro: "Fechamento e vencimento precisam ser dias diferentes." };
  if (limite !== null && limite <= 0) return { erro: "O limite precisa ser maior que zero (ou fique em branco)." };
  if (limiteTexto !== "" && limite === null) return { erro: "Informe um limite válido." };
  return { nome, fechamento, vencimento, limite };
}

export async function criarCartao(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const c = lerCartao(formData);
    if ("erro" in c) return falha(c.erro);
    // O dono de um cartão pessoal vem do contexto, nunca do formulário.
    const casal = texto(formData, "escopo") === "casal";
    const { error } = await supabase.from("cartoes").insert({
      household_id: ctx.householdId,
      nome: c.nome,
      dia_fechamento: c.fechamento,
      dia_vencimento: c.vencimento,
      limite: c.limite,
      resp_type: casal ? "casal" : "member",
      resp_member_id: casal ? null : ctx.memberId,
      created_by: ctx.userId,
    });
    if (error) return falha(error.code === "23505" ? JA_EXISTE : msgErro(error, "Não foi possível criar o cartão."));
    revalidar();
    return OK;
  });
}

// Mudar os dias vale para as próximas compras: as já lançadas continuam na fatura em que caíram.
export async function editarCartao(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Cartão inválido.");
    const c = lerCartao(formData);
    if ("erro" in c) return falha(c.erro);
    const { data, error } = await supabase
      .from("cartoes")
      .update({ nome: c.nome, dia_fechamento: c.fechamento, dia_vencimento: c.vencimento, limite: c.limite })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .select("id");
    if (error) return falha(error.code === "23505" ? JA_EXISTE : msgErro(error, "Não foi possível salvar o cartão."));
    if (!data?.length) return falha(SUMIU);
    revalidar();
    return OK;
  });
}

// Arquivar tira o cartão dos formulários, mas guarda as compras e as faturas que faltam pagar.
export async function arquivarCartao(id: string, arquivado: boolean): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id) || typeof arquivado !== "boolean") return falha("Cartão inválido.");
    const { data, error } = await supabase
      .from("cartoes")
      .update({ arquivado })
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .select("id");
    if (error) return falha(msgErro(error, "Não foi possível atualizar o cartão."));
    if (!data?.length) return falha(SUMIU);
    revalidar();
    return OK;
  });
}

// Excluir só cartão sem compras: com elas o banco recusa (chave estrangeira, 23503) e o cartão deve ser arquivado.
export async function excluirCartao(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Cartão inválido.");
    const { data, error } = await supabase.from("cartoes").delete().eq("id", id).eq("household_id", ctx.householdId).select("id");
    if (error) {
      return falha(
        error.code === "23503"
          ? "Este cartão tem compras. Arquive em vez de excluir, para não perder o histórico."
          : msgErro(error, "Não foi possível excluir o cartão."),
      );
    }
    if (!data?.length) return falha(SUMIU);
    revalidar();
    return OK;
  });
}

// Paga a fatura inteira (todas as compras "A Pagar" do cartão com esse vencimento) de uma vez, no banco. A conta é
// opcional: sem ela, só marca como paga. Quem confere cartão, conta e escopo é a função pagar_fatura (0028).
export async function pagarFatura(cartaoId: string, vencimento: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (_ctx, supabase) => {
    if (!ehUuid(cartaoId)) return falha("Cartão inválido.");
    if (typeof vencimento !== "string" || !dataNaFaixa(vencimento)) return falha("Fatura inválida.");
    const contaId = texto(formData, "contaId");
    if (contaId && !ehUuid(contaId)) return falha("Conta inválida.");
    const { error } = await supabase.rpc("pagar_fatura", {
      p_cartao: cartaoId,
      p_vencimento: vencimento,
      p_conta: contaId || null,
    });
    if (error) return falha(msgErro(error, "Não foi possível pagar a fatura."));
    revalidar();
    return OK;
  });
}
