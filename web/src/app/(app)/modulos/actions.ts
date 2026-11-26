"use server";

import { MSG_SEM_SESSAO } from "@/lib/actions";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdContext } from "@/lib/household";
import { msgErro } from "@/lib/erros";
import { argsDoModelo, MODELOS } from "@/lib/modelos";
import { modulosDoFormulario, type ModuloId } from "@/lib/modulos";
import { lerPrimeiroAcesso, perguntarDivisao } from "@/lib/primeiro-acesso";
import type { ActionResult } from "@/lib/actions";

type Cliente = Awaited<ReturnType<typeof createClient>>;

// Preferência de tela de cada pessoa (não é dado da família nem regra de acesso): vai nos metadados da conta.
async function gravarModulos(supabase: Cliente, modulos: ModuloId[], destino: "/mais" | "/dashboard"): Promise<ActionResult> {
  const { error } = await supabase.auth.updateUser({ data: { modulos } });
  if (error) return { error: "Não foi possível salvar a escolha. Tente de novo." };
  // O menu e o proxy leem a escolha do token: sem renovar, o token antigo traria a pessoa de volta para cá.
  const { error: erroRenovar } = await supabase.auth.refreshSession();
  // Renovação recusada = sessão já encerrada no Supabase (ex.: refresh token reapresentado). O @supabase/ssr não apaga
  // os cookies nesse caso e o token antigo vale até 1 h: o proxy traria a pessoa de volta para cá sem saída (o login
  // também redireciona quem tem sessão). Sai e entra de novo; o token novo já vem com a escolha salva.
  if (erroRenovar) {
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login");
  }

  revalidatePath("/", "layout");
  redirect(destino);
}

export async function salvarModulos(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const supabase = await createClient();
  // Só dois destinos possíveis (nada vindo do formulário vira URL).
  return gravarModulos(supabase, modulosDoFormulario(formData), formData.get("voltar") === "mais" ? "/mais" : "/dashboard");
}

// Primeiro acesso: as 3 perguntas (lib/primeiro-acesso.ts). Tudo é conferido antes de gravar. Os módulos vão por último
// e cada passo pula o que já existe (fixo com a mesma descrição, projeto ativo do mesmo modelo): se algo falhar no meio,
// reenviar o formulário não duplica nada.
export async function concluirPrimeiroAcesso(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await getHouseholdContext();
  if (!ctx) return { error: MSG_SEM_SESSAO };
  const supabase = await createClient();

  const [resPartes, resAtivos] = await Promise.all([
    supabase
      .from("household_members")
      .select("id, parte_pct")
      .eq("household_id", ctx.householdId)
      .returns<{ id: string; parte_pct: number | null }[]>(),
    supabase
      .from("projetos")
      .select("modelo")
      .eq("household_id", ctx.householdId)
      .eq("status", "Ativo")
      .returns<{ modelo: string | null }[]>(),
  ]);
  if (resPartes.error || resAtivos.error) return { error: "Não foi possível carregar os dados iniciais. Tente de novo." };
  const partesAtuais = resPartes.data;
  const ativos = resAtivos.data;
  const parteDe = new Map((partesAtuais ?? []).map((p) => [p.id, p.parte_pct]));
  const comDivisao = perguntarDivisao(ctx.members.map((m) => parteDe.get(m.id) ?? null));
  // Quem entra por convite não recria o projeto que o outro já montou.
  const modelosAtivos = (ativos ?? []).flatMap((p) => (p.modelo ? [p.modelo] : []));
  const lido = lerPrimeiroAcesso(
    formData,
    ctx.members.map((m) => m.id),
    comDivisao,
    modelosAtivos,
  );
  if (!lido.ok) return { error: lido.erro };
  const { modulos, projetos, partes, fixos } = lido.respostas;

  if (partes) {
    const { error } = await supabase.rpc("definir_partes", { p_membros: ctx.members.map((m) => m.id), p_partes: partes });
    if (error) return { error: msgErro(error, "Não foi possível salvar a divisão.") };
  }

  if (fixos.length > 0) {
    const [resCategorias, resFormas, resFixos] = await Promise.all([
      supabase.from("categorias").select("id, nome").eq("household_id", ctx.householdId).returns<{ id: string; nome: string }[]>(),
      supabase
        .from("formas_pagamento")
        .select("id, nome")
        .eq("household_id", ctx.householdId)
        .order("nome")
        .returns<{ id: string; nome: string }[]>(),
      supabase.from("recorrentes").select("descricao").eq("household_id", ctx.householdId).returns<{ descricao: string }[]>(),
    ]);
    const formas = resFormas.data ?? [];
    if (resCategorias.error || resFormas.error || resFixos.error) {
      return { error: "Não foi possível carregar categorias ou contas fixas. Tente de novo." };
    }
    // Conta de casa costuma ser boleto; quem paga de outro jeito troca no Planejar.
    const forma = formas.find((f) => /boleto/i.test(f.nome)) ?? formas.find((f) => /pix/i.test(f.nome)) ?? formas[0];
    if (!forma) return { error: "Cadastre uma forma de pagamento antes dos fixos (Conta → Formas de pagamento)." };
    const categoriaPorNome = new Map((resCategorias.data ?? []).map((c) => [c.nome.toLowerCase(), c.id]));
    const jaCadastrados = new Set((resFixos.data ?? []).map((r) => r.descricao.toLowerCase()));
    const emFamilia = ctx.members.length > 1;

    for (const { fixo, valor, dia } of fixos) {
      if (jaCadastrados.has(fixo.descricao.toLowerCase())) continue;
      let categoriaId = categoriaPorNome.get(fixo.categoria.toLowerCase());
      if (!categoriaId) {
        const { data: criada, error } = await supabase
          .from("categorias")
          .insert({ household_id: ctx.householdId, nome: fixo.categoria, nivel1: "Despesa Fixa", nivel2: fixo.nivel2 })
          .select("id")
          .single<{ id: string }>();
        if (error || !criada) return { error: `Não foi possível criar a categoria de ${fixo.descricao}.` };
        categoriaId = criada.id;
      }
      const doCasal = emFamilia && fixo.daFamilia;
      const { error } = await supabase.from("recorrentes").insert({
        household_id: ctx.householdId,
        descricao: fixo.descricao,
        categoria_id: categoriaId,
        forma_pagamento_id: forma.id,
        valor,
        dia_vencimento: dia,
        ...(doCasal
          ? { resp_type: "casal" as const, resp_member_id: null, split_pct: 50, pago_por: ctx.memberId }
          : { resp_type: "member" as const, resp_member_id: ctx.memberId, split_pct: null, pago_por: null }),
      });
      if (error) return { error: msgErro(error, `Não foi possível cadastrar ${fixo.descricao}.`) };
    }
  }

  for (const { modelo, data } of projetos) {
    const { data: criado, error } = await supabase
      .from("projetos")
      .insert({
        household_id: ctx.householdId,
        nome: MODELOS[modelo].nome,
        icone: MODELOS[modelo].icone,
        orcamento_total: 0,
        data_limite: data,
        created_by: ctx.userId,
        resp_type: "casal",
        resp_member_id: null,
      })
      .select("id")
      .single<{ id: string }>();
    if (error || !criado) return { error: `Não foi possível criar o projeto ${MODELOS[modelo].nome}.` };
    const { error: erroModelo } = await supabase.rpc(
      "aplicar_modelo",
      argsDoModelo(criado.id, ctx.householdId, modelo, data),
    );
    if (erroModelo) {
      // A RPC volta atrás inteira: o projeto vazio sai, para o reenvio criar de novo com o modelo.
      const { error: erroApagar } = await supabase
        .from("projetos")
        .delete()
        .eq("id", criado.id)
        .eq("household_id", ctx.householdId);
      // Projeto que ficou sem modelo não conta como "já existe": reenviar criaria outro. Melhor mandar conferir.
      if (erroApagar) return { error: `O projeto ${MODELOS[modelo].nome} ficou sem as etapas. Confira em Projetos antes de tentar de novo.` };
      return { error: msgErro(erroModelo, `Não foi possível montar o projeto ${MODELOS[modelo].nome}. Tente de novo.`) };
    }
  }

  return gravarModulos(supabase, modulos, "/dashboard");
}
