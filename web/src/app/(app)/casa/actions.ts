"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { comContexto, falha, OK, type ActionResult } from "@/lib/actions";
import { msgErro } from "@/lib/erros";
import { ehUuid, numero, opcional, texto, VALOR_MAXIMO } from "@/lib/form";
import { hojeSP } from "@/lib/periodo";

const revalidar = () => revalidatePath("/casa");

const TIPOS_INV = ["item", "eletrodomestico", "reforma", "enxoval"] as const;
const STATUS_INV = ["desejado", "comprado", "instalado"] as const;

function somarDiasISO(dataIso: string, dias: number): string {
  const base = new Date(`${dataIso}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + dias);
  return base.toISOString().slice(0, 10);
}

function somarAnosISO(dataIso: string, anos: number): string {
  const base = new Date(`${dataIso}T12:00:00Z`);
  base.setUTCFullYear(base.getUTCFullYear() + anos);
  return base.toISOString().slice(0, 10);
}

export async function adicionarItemCasa(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const room = texto(formData, "room");
    const name = texto(formData, "name");
    const kind = texto(formData, "kind");
    const status = texto(formData, "status");
    const priceTexto = texto(formData, "price");
    const price = priceTexto ? Math.round(numero(formData, "price") * 100) / 100 : null;
    const warrantyUntil = opcional(formData, "warranty_until");
    const nextMaintenanceOn = opcional(formData, "next_maintenance_on");

    if (!room || room.length > 40) return falha("Informe o cômodo (até 40 caracteres).");
    if (!name || name.length > 80) return falha("Informe o item (até 80 caracteres).");
    if (!(TIPOS_INV as readonly string[]).includes(kind)) return falha("Tipo inválido.");
    if (!(STATUS_INV as readonly string[]).includes(status)) return falha("Status inválido.");
    if (price !== null && (!Number.isFinite(price) || price < 0)) return falha("Valor inválido.");
    if (price !== null && price >= VALOR_MAXIMO) return falha("Valor acima do limite.");

    const { error } = await supabase.from("home_inventory").insert({
      household_id: ctx.householdId,
      room,
      name,
      kind,
      status,
      price,
      warranty_until: warrantyUntil,
      next_maintenance_on: nextMaintenanceOn,
      created_by: ctx.userId,
    });
    if (error) return falha(msgErro(error, "Não foi possível salvar o item da casa."));
    revalidar();
    return OK;
  });
}

export async function avancarStatusItemCasa(id: string, proximoStatus: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id) || !(STATUS_INV as readonly string[]).includes(proximoStatus)) return falha("Item inválido.");

    const { data: item, error: errBusca } = await supabase
      .from("home_inventory")
      .select("id, room, name, kind, status, price, warranty_until")
      .eq("id", id)
      .eq("household_id", ctx.householdId)
      .maybeSingle<{
        id: string;
        room: string;
        name: string;
        kind: string;
        status: string;
        price: number | null;
        warranty_until: string | null;
      }>();

    if (errBusca || !item) return falha("Item não encontrado.");

    const virouComprado = proximoStatus === "comprado" && item.status === "desejado";
    const hoje = hojeSP();

    const payloadUpdate: {
      status: string;
      purchased_on?: string;
      warranty_until?: string | null;
    } = { status: proximoStatus };

    if (virouComprado) {
      const novaGarantia =
        item.kind === "eletrodomestico" && !item.warranty_until
          ? somarAnosISO(hoje, 1)
          : item.warranty_until;
      payloadUpdate.purchased_on = hoje;
      payloadUpdate.warranty_until = novaGarantia;
    }

    const { error } = await supabase
      .from("home_inventory")
      .update(payloadUpdate)
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível atualizar o status."));

    if (virouComprado) {
      if (item.kind === "eletrodomestico") {
        const { data: rotinasExistentes } = await supabase
          .from("chore_schedules")
          .select("id, title")
          .eq("household_id", ctx.householdId)
          .returns<{ id: string; title: string }[]>();

        const nomeLower = item.name.toLowerCase();
        const jaTemRotina = (rotinasExistentes ?? []).some((r) =>
          r.title.toLowerCase().includes(nomeLower),
        );

        if (!jaTemRotina) {
          await supabase.from("chore_schedules").insert({
            household_id: ctx.householdId,
            title: `Manutenção / limpeza: ${item.name}`.slice(0, 80),
            every_days: 90,
            next_due_on: somarDiasISO(hoje, 90),
            created_by: ctx.userId,
          });
        }
      }
    }

    revalidar();
    // Comprado com preço: abre o Lançar já preenchido (nome, cômodo, valor) em vez de gravar um gasto calado, com
    // forma, parcelas e quem pagou adivinhados. A pessoa confere e salva.
    if (virouComprado && item.price && item.price > 0) redirect(`/lancamentos/novo?item=${item.id}`);
    return OK;
  });
}

export async function excluirItemCasa(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Item inválido.");
    const { error } = await supabase
      .from("home_inventory")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir o item."));
    revalidar();
    return OK;
  });
}

export async function criarRotinaDomestica(formData: FormData): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const title = texto(formData, "title");
    const everyDays = Math.floor(numero(formData, "every_days"));
    const assignedMemberId = opcional(formData, "assigned_member_id");
    if (!title || title.length > 80) return falha("Informe a tarefa (até 80 caracteres).");
    if (!Number.isFinite(everyDays) || everyDays < 1 || everyDays > 365) {
      return falha("A frequência deve ser entre 1 e 365 dias.");
    }
    if (assignedMemberId && !ctx.members.some((m) => m.id === assignedMemberId)) {
      return falha("Responsável inválido.");
    }

    const { error } = await supabase.from("chore_schedules").insert({
      household_id: ctx.householdId,
      title,
      every_days: everyDays,
      assigned_member_id: assignedMemberId,
      next_due_on: hojeSP(),
      created_by: ctx.userId,
    });
    if (error) return falha(msgErro(error, "Não foi possível criar a rotina."));
    revalidar();
    return OK;
  });
}

export async function adicionarRotinaSugerida(titulo: string, dias: number): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    const title = titulo.trim().slice(0, 80);
    const everyDays = Math.floor(dias);
    if (!title) return falha("Título inválido.");
    if (!Number.isFinite(everyDays) || everyDays < 1 || everyDays > 365) {
      return falha("A frequência deve ser entre 1 e 365 dias.");
    }

    const { data: existentes } = await supabase
      .from("chore_schedules")
      .select("id, title")
      .eq("household_id", ctx.householdId)
      .returns<{ id: string; title: string }[]>();

    if ((existentes ?? []).some((r) => r.title.toLowerCase() === title.toLowerCase())) {
      return OK;
    }

    const { error } = await supabase.from("chore_schedules").insert({
      household_id: ctx.householdId,
      title,
      every_days: everyDays,
      assigned_member_id: null,
      next_due_on: hojeSP(),
      created_by: ctx.userId,
    });
    if (error) return falha(msgErro(error, "Não foi possível adicionar a rotina sugerida."));
    revalidar();
    return OK;
  });
}

export async function concluirRotinaDomestica(id: string, everyDays: number): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id) || !Number.isFinite(everyDays) || everyDays < 1) return falha("Rotina inválida.");
    const hoje = hojeSP();
    const proxima = somarDiasISO(hoje, Math.min(365, Math.floor(everyDays)));

    const { error } = await supabase
      .from("chore_schedules")
      .update({ last_done_on: hoje, next_due_on: proxima })
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível concluir a rotina."));
    revalidar();
    return OK;
  });
}

export async function excluirRotinaDomestica(id: string): Promise<ActionResult> {
  return comContexto(async (ctx, supabase) => {
    if (!ehUuid(id)) return falha("Rotina inválida.");
    const { error } = await supabase
      .from("chore_schedules")
      .delete()
      .eq("id", id)
      .eq("household_id", ctx.householdId);
    if (error) return falha(msgErro(error, "Não foi possível excluir a rotina."));
    revalidar();
    return OK;
  });
}
