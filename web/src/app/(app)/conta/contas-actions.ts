"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { ehUuid, numero, texto } from "@/lib/form";
import { msgErro } from "@/lib/erros";
import { nomeDeCadastro } from "@/lib/cadastros";
import { ehTipoConta, saldoValido } from "@/lib/contas";

// Contas aparecem no Início, no Extrato e nos formulários: renova o app todo (como os cadastros).
function revalidar() {
  revalidatePath("/", "layout");
}

const JA_EXISTE = "Já existe uma conta com esse nome.";

// Cheque especial (0028), opcional: só quando o formulário traz os campos (a tela só os mostra com a migration
// aplicada). Vazio = não informado.
function lerChequeEspecial(
  formData: FormData,
): { erro: string } | { campos: { limite_cheque_especial: number | null; dias_sem_juros: number | null } } | null {
  if (!formData.has("limiteCheque")) return null;
  const limiteTexto = texto(formData, "limiteCheque");
  const diasTexto = texto(formData, "diasSemJuros");
  const limite = limiteTexto === "" ? null : saldoValido(numero(formData, "limiteCheque"));
  const dias = diasTexto === "" ? null : Number(diasTexto);
  if (limiteTexto !== "" && (limite === null || limite <= 0)) {
    return { erro: "Informe um limite de cheque especial maior que zero (ou deixe em branco)." };
  }
  if (dias !== null && !(Number.isInteger(dias) && dias >= 0 && dias <= 31)) {
    return { erro: "Dias sem juros: de 0 a 31 (ou deixe em branco)." };
  }
  return { campos: { limite_cheque_especial: limite, dias_sem_juros: dias } };
}

export async function criarConta(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const nome = nomeDeCadastro(texto(formData, "nome"));
    const tipo = texto(formData, "tipo");
    const saldoInicial = saldoValido(numero(formData, "saldo"));
    const cheque = lerChequeEspecial(formData);
    if (!nome) return falha("Informe o nome (até 60 letras).");
    if (!ehTipoConta(tipo)) return falha("Escolha o tipo da conta.");
    if (saldoInicial === null) return falha("Informe um saldo válido.");
    if (cheque && "erro" in cheque) return falha(cheque.erro);

    // O dono de uma conta pessoal vem do contexto, nunca do formulário.
    const casal = texto(formData, "escopo") === "casal";
    const { error } = await supabase.from("contas").insert({
      household_id: ctx.householdId,
      nome,
      tipo,
      saldo_inicial: saldoInicial,
      resp_type: casal ? "casal" : "member",
      resp_member_id: casal ? null : ctx.memberId,
      created_by: ctx.userId,
      // Cheque especial só faz sentido em conta corrente.
      ...(cheque && "campos" in cheque && tipo === "corrente" ? cheque.campos : {}),
    });
    if (error) return falha(error.code === "23505" ? JA_EXISTE : msgErro(error, "Não foi possível criar a conta."));
    revalidar();
    return OK;
  });
}

// Nome e "saldo atual" (o que o banco mostra hoje). O saldo só é mexido se o valor digitado for diferente
// do que a tela mostrava ao abrir (`saldoOriginal`): salvar só o nome nunca reajusta o saldo, nem
// desfaz um pagamento que entrou depois de a tela ser aberta. O acerto em si é uma função do banco
// (ajustar_saldo_conta): ler o saldo e gravar numa instrução só.
export async function editarConta(id: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const nome = nomeDeCadastro(texto(formData, "nome"));
    if (!ehUuid(id)) return falha("Conta inválida.");
    if (!nome) return falha("Informe o nome (até 60 letras).");

    // Campo vazio ou ausente = não mexe no saldo (Number("") seria 0 e zeraria a conta).
    const digitado = texto(formData, "saldo");
    const saldoNovo = digitado === "" ? null : saldoValido(numero(formData, "saldo"));
    if (digitado !== "" && saldoNovo === null) return falha("Informe um saldo válido.");
    const saldoMudou = saldoNovo !== null && saldoNovo !== saldoValido(numero(formData, "saldoOriginal"));
    const cheque = lerChequeEspecial(formData);
    if (cheque && "erro" in cheque) return falha(cheque.erro);

    let camposCheque: { limite_cheque_especial: number | null; dias_sem_juros: number | null } | undefined;
    if (cheque && "campos" in cheque) {
      const { data: atual } = await supabase
        .from("contas")
        .select("tipo")
        .eq("id", id)
        .eq("household_id", ctx.householdId)
        .maybeSingle<{ tipo: string }>();
      if (atual?.tipo === "corrente") camposCheque = cheque.campos;
    }

    const { error } = await supabase
      .from("contas")
      .update({ nome, ...(camposCheque ?? {}) })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(error.code === "23505" ? JA_EXISTE : msgErro(error, "Não foi possível salvar a conta."));

    if (saldoMudou) {
      const { error: erroSaldo } = await supabase.rpc("ajustar_saldo_conta", { p_conta: id, p_saldo: saldoNovo });
      if (erroSaldo) return falha(msgErro(erroSaldo, "O nome foi salvo, mas não foi possível acertar o saldo."));
    }
    revalidar();
    return OK;
  });
}

// Arquivar tira a conta dos formulários e do total, mas guarda o histórico.
export async function arquivarConta(id: string, arquivada: boolean): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Conta inválida.");
    const { error } = await supabase
      .from("contas")
      .update({ arquivada: arquivada === true })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível atualizar a conta."));
    revalidar();
    return OK;
  });
}

// Excluir só vale para conta sem história: com lançamentos ou transferências o próprio banco recusa
// (chave estrangeira, 23503) e a conta deve ser arquivada.
export async function excluirConta(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Conta inválida.");
    const { error } = await supabase.from("contas").delete().eq("id", id).eq("household_id", ctx.householdId);
    if (error) {
      return falha(
        error.code === "23503"
          ? "Esta conta tem lançamentos ou transferências. Arquive em vez de excluir, para não perder o histórico."
          : msgErro(error, "Não foi possível excluir a conta."),
      );
    }
    revalidar();
    return OK;
  });
}
