"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { ehUuid, numero, texto } from "@/lib/form";
import { msgErro } from "@/lib/erros";
import { extratoDoMes } from "@/lib/periodo";
import { saldoValido, validarTransferencia } from "@/lib/contas";

// A transferência mexe no saldo (Início), na lista do Extrato e na tela de contas.
function revalidar() {
  revalidatePath("/dashboard");
  revalidatePath("/lancamentos");
  revalidatePath("/conta/contas");
}

export async function criarTransferencia(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const origem = texto(formData, "origem");
    const destino = texto(formData, "destino");
    const data = texto(formData, "data");
    const descricao = texto(formData, "descricao");
    const valor = saldoValido(numero(formData, "valor")) ?? Number.NaN;

    const erro = validarTransferencia({ origem, destino, valor, data });
    if (erro) return falha(erro);
    if (!ehUuid(origem) || !ehUuid(destino)) return falha("Conta inválida.");
    if (descricao.length > 120) return falha("A descrição pode ter até 120 letras.");

    // As duas contas têm que existir para este usuário (a RLS esconde a conta pessoal do outro) e
    // estar ativas; o banco ainda confere de novo (chave composta com a família + policy).
    const { data: contas } = await supabase
      .from("contas")
      .select("id, arquivada")
      .in("id", [origem, destino])
      .eq("household_id", ctx.householdId);
    if (!contas || contas.length !== 2 || contas.some((c) => c.arquivada)) {
      return falha("Conta inválida ou arquivada.");
    }

    const { error } = await supabase.from("transferencias").insert({
      household_id: ctx.householdId,
      data,
      descricao: descricao || "Transferência",
      valor,
      conta_origem: origem,
      conta_destino: destino,
      created_by: ctx.userId,
    });
    if (error) return falha(msgErro(error, "Não foi possível registrar a transferência."));

    revalidar();
    redirect(extratoDoMes(data));
  });
}

export async function excluirTransferencia(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Transferência inválida.");
    const { error } = await supabase
      .from("transferencias")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir a transferência."));
    revalidar();
    return OK;
  });
}
