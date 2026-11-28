"use server";

import { revalidatePath } from "next/cache";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { msgErro } from "@/lib/erros";
import { ehUuid, texto } from "@/lib/form";
import { dataNaFaixa } from "@/lib/lancamentos";
import { hojeSP } from "@/lib/periodo";
import { ehEspecie, proximoDepoisDe, tipoDeCuidado } from "@/lib/pets";

const revalidar = () => {
  revalidatePath("/pets");
  revalidatePath("/dashboard");
};

const dataValida = (s: string): boolean => dataNaFaixa(s, "1980-01-01");
// Data opcional de formulário: "" = não informada (null); texto que não é data válida na faixa = inválida (undefined).
const dataOpcional = (bruto: string): string | null | undefined =>
  bruto === "" ? null : dataValida(bruto) ? bruto : undefined;

// Cria (sem `id`) ou edita a ficha do pet.
export async function salvarPet(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const id = texto(formData, "id");
    const nome = texto(formData, "nome");
    const especie = texto(formData, "especie");
    const nascidoEm = dataOpcional(texto(formData, "nascido_em"));
    const pesoBruto = texto(formData, "peso_kg").replace(",", ".");
    // Arredonda antes de conferir: 199,999 viraria 200,00 e 0,004 viraria 0, que o banco recusa.
    const peso = pesoBruto === "" ? null : Math.round(Number(pesoBruto) * 100) / 100;

    if (id && !ehUuid(id)) return falha("Pet inválido.");
    if (!nome || nome.length > 40) return falha("Informe o nome do pet (até 40 caracteres).");
    if (!ehEspecie(especie)) return falha("Escolha a espécie.");
    if (nascidoEm === undefined || (nascidoEm && (nascidoEm > hojeSP() || nascidoEm < "1980-01-01"))) {
      return falha("Data de nascimento inválida.");
    }
    if (peso !== null && !(Number.isFinite(peso) && peso > 0 && peso < 200)) return falha("Peso inválido (em kg, ex.: 8,5).");

    const campos = { nome, especie, nascido_em: nascidoEm, peso_kg: peso };
    if (id) {
      // Com o `select`, dá para saber se alguma linha mudou: pet que a outra pessoa excluiu não vira "Ficha salva.".
      const { data, error } = await supabase
        .from("pets")
        .update(campos)
        .eq("id", id)
        .eq("household_id", ctx.householdId)
        .select("id")
        .returns<{ id: string }[]>();
      if (error) return falha(msgErro(error, "Não foi possível salvar o pet."));
      if (!data?.length) return falha("Esse pet não existe mais. Atualize a página.");
    } else {
      const { error } = await supabase
        .from("pets")
        .insert({ ...campos, household_id: ctx.householdId, created_by: ctx.userId });
      if (error) return falha(msgErro(error, "Não foi possível salvar o pet."));
    }
    revalidar();
    return OK;
  });
}

// Os cuidados do pet saem junto (cascade da 0029).
export async function excluirPet(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Pet inválido.");
    const { error } = await supabase.from("pets").delete().eq("id", id).eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir o pet."));
    revalidar();
    return OK;
  });
}

export async function criarCuidado(petId: string, formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(petId)) return falha("Pet inválido.");
    const tipo = tipoDeCuidado(texto(formData, "tipo"));
    if (!tipo) return falha("Escolha o tipo de cuidado.");
    // Sem nome, vale o do tipo ("Banho e tosa"); com nome, é o que diferencia duas vacinas ("V10", "Antirrábica").
    const nome = texto(formData, "nome") || tipo.rotulo;
    if (nome.length > 60) return falha("Nome longo demais (até 60 caracteres).");

    const feitoEm = dataOpcional(texto(formData, "feito_em"));
    const proximoInformado = dataOpcional(texto(formData, "proximo_em"));
    if (feitoEm === undefined || proximoInformado === undefined) return falha("Data inválida.");
    if (feitoEm && feitoEm > hojeSP()) return falha('"Feito em" não pode ser uma data futura: use "Próximo em".');

    const intervaloBruto = texto(formData, "intervalo_dias");
    // Em branco: a sugestão do tipo (vacina 365, vermífugo 90); os demais ficam sem repetição.
    const intervalo = intervaloBruto === "" ? tipo.intervalo : Number(intervaloBruto);
    if (intervalo !== null && !(Number.isInteger(intervalo) && intervalo >= 1 && intervalo <= 1100)) {
      return falha("Intervalo inválido: informe de 1 a 1100 dias.");
    }

    // Sem nenhuma data, mas com intervalo ("ração a cada 30 dias"): conta a partir de hoje.
    const proximoEm =
      proximoInformado ?? (feitoEm ? proximoDepoisDe(feitoEm, intervalo) : proximoDepoisDe(hojeSP(), intervalo));
    if (!feitoEm && !proximoEm) return falha("Informe quando foi feito, para quando está marcado ou de quantos em quantos dias repete.");

    // O pet de outra família não passa: a chave composta (pet_id, household_id) da 0029 recusa a linha.
    const gravar = (tipoGravado: string) =>
      supabase.from("pet_cuidados").insert({
        household_id: ctx.householdId,
        pet_id: petId,
        tipo: tipoGravado,
        nome,
        feito_em: feitoEm,
        proximo_em: proximoEm,
        intervalo_dias: intervalo,
        created_by: ctx.userId,
      });
    let { error } = await gravar(tipo.id);
    // Antes da 0034 o banco não conhece o tipo "racao" (check 23514): grava como "outro", com o nome "Ração".
    if (error?.code === "23514" && tipo.id === "racao") ({ error } = await gravar("outro"));
    if (error) return falha(msgErro(error, "Não foi possível salvar o cuidado."));
    revalidar();
    return OK;
  });
}

// "Feito hoje": a última vez vira hoje e a próxima anda pelo intervalo (sem intervalo, fica só o registro).
export async function marcarCuidadoFeito(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Cuidado inválido.");
    const { data: atual, error: erroLeitura } = await supabase
      .from("pet_cuidados")
      .select("intervalo_dias")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{ intervalo_dias: number | null }>();
    if (erroLeitura || !atual) return falha("Cuidado não encontrado.");

    const hoje = hojeSP();
    const { error } = await supabase
      .from("pet_cuidados")
      .update({ feito_em: hoje, proximo_em: proximoDepoisDe(hoje, atual.intervalo_dias) })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível marcar como feito."));
    revalidar();
    return OK;
  });
}

export async function excluirCuidado(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Cuidado inválido.");
    const { error } = await supabase.from("pet_cuidados").delete().eq("id", id).eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir o cuidado."));
    revalidar();
    return OK;
  });
}
