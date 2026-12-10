import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { ehUuid } from "@/lib/form";
import { categoriaDoMercado } from "@/lib/compras";
import { unwrap } from "@/lib/consulta";
import { categoriaServeTipo, dataNaFaixa, sugestoesDeCategoria, sugestoesDeTexto, ultimosValoresPorDescricao } from "@/lib/lancamentos";
import { LancamentoForm, type CartaoOpcao, type ContaOpcao, type ProjetoOpcao } from "@/components/lancamentos/LancamentoForm";
import { criarLancamento } from "../actions";
import type { Categoria, FormaPagamento, Lancamento } from "@/lib/supabase/types";

export const metadata: Metadata = { title: "Novo lançamento" };

export default async function NovoLancamentoPage({
  searchParams,
}: {
  searchParams: Promise<{
    copiar?: string;
    compra?: string;
    valor?: string;
    tipo?: string;
    item?: string;
    status?: string;
    categoria?: string;
    descricao?: string;
    escopo?: string;
    onde?: string;
    projeto?: string;
    data?: string;
  }>;
}) {
  const ctx = await exigirHousehold();
  const { copiar, compra, valor, tipo, item, status, categoria, descricao, escopo, onde, projeto, data } = await searchParams;
  // "Lance a renda" (Início): ?tipo=Receita abre já em Receita. Só os dois tipos valem; qualquer outro se ignora.
  const tipoInicial = tipo === "Receita" || tipo === "Despesa" ? tipo : undefined;
  // "Lançar conta a pagar" (A pagar e receber): ?status=A%20Pagar abre em "Agendar" ("Vou receber" na receita).
  const statusInicial = status === "A Pagar" ? status : undefined;

  const supabase = await createClient();
  const nenhum = { data: null };
  const [
    resCategorias,
    resFormas,
    { data: projetos },
    { data: contas },
    { data: recentes },
    { data: cartoes },
    { data: modelo },
    { data: lista },
    { data: itemDoInventario },
  ] =
    await Promise.all([
      supabase
        .from("categorias")
        .select("id, household_id, nome, nivel1, nivel2")
        .eq("household_id", ctx.householdId)
        .order("nivel1")
        .order("nome")
        .returns<Categoria[]>(),
      supabase
        .from("formas_pagamento")
        .select("id, household_id, nome")
        .eq("household_id", ctx.householdId)
        .order("nome")
        .returns<FormaPagamento[]>(),
      // Sem a 0004 aplicada a query falha e vira lista vazia (o select de projeto não aparece).
      supabase
        .from("projetos")
        .select("*") // "*": data_inicio só existe depois da 0036 (pedida pelo nome, derrubaria a leitura)
        .eq("household_id", ctx.householdId)
        .order("nome")
        .returns<ProjetoOpcao[]>(),
      // Idem sem a 0008: lista vazia e o campo "Conta" não aparece.
      supabase
        .from("contas")
        .select("id, nome, resp_type, arquivada")
        .eq("household_id", ctx.householdId)
        .eq("arquivada", false)
        .order("nome")
        .returns<ContaOpcao[]>(),
      // Base das sugestões de fornecedor (datalist), categoria (atalhos) e último preço pago.
      supabase
        .from("lancamentos")
        .select("fornecedor, descricao, categoria_id, tipo, valor")
        .eq("household_id", ctx.householdId)
        .order("created_at", { ascending: false })
        .limit(500)
        .returns<Pick<Lancamento, "fornecedor" | "descricao" | "categoria_id" | "tipo" | "valor">[]>(),
      // Sem a 0028 a query falha e vira lista vazia (Crédito sem cartão, como antes).
      supabase
        .from("cartoes")
        .select("id, nome, dia_fechamento, dia_vencimento, resp_type, arquivado")
        .eq("household_id", ctx.householdId)
        .eq("arquivado", false)
        .order("nome")
        .returns<CartaoOpcao[]>(),
      // "Repetir": ?copiar=<id> preenche o formulário com um lançamento da família (só uuid vai à consulta).
      ehUuid(copiar)
        ? supabase.from("lancamentos").select("*").eq("id", copiar).eq("household_id", ctx.householdId).maybeSingle<Lancamento>()
        : nenhum,
      // "Fechar a compra" (/compras): ?compra=<lista> começa o lançamento com o nome da lista e a categoria do
      // mercado. Antes da 0012 a tabela não existe: a consulta devolve nada e o formulário abre em branco.
      ehUuid(compra)
        ? supabase
            .from("listas_compras")
            .select("nome, compartilhada_com")
            .eq("id", compra)
            .eq("household_id", ctx.householdId)
            .maybeSingle<{ nome: string; compartilhada_com: string[] | null }>()
        : nenhum,
      // "Comprado" num item da Casa (/casa): ?item=<id> começa o lançamento com o nome, o cômodo e o preço do item e
      // uma categoria de casa/moradia. Antes da 0023 a tabela não existe: a consulta devolve nada e o formulário abre
      // em branco.
      ehUuid(item)
        ? supabase
            .from("home_inventory")
            .select("name, room, price")
            .eq("id", item)
            .eq("household_id", ctx.householdId)
            .maybeSingle<{ name: string; room: string; price: number | null }>()
        : nenhum,
    ]);
  // Sem categorias ou formas o formulário não salva: erro de leitura vai para a tela de erro, não abre vazio.
  const categorias = unwrap(resCategorias);
  const formasPagamento = unwrap(resFormas);

  const itemDaCasa = lista ? null : itemDoInventario;
  const categoriasDespesa = categorias.filter((c) => categoriaServeTipo(c.nivel1, "Despesa"));
  // "Lançar gasto do pet" (/pets): ?categoria=<id>&descricao=… abre já na categoria. Só categoria de despesa desta família.
  const categoriaPedida = ehUuid(categoria) ? categoriasDespesa.find((c) => c.id === categoria)?.id : undefined;
  const inicial = lista
    ? {
        // Lista de algumas pessoas: o nome não vai para o lançamento, que a família inteira pode ver.
        descricao: lista.compartilhada_com === null ? lista.nome : "Mercado",
        // Soma dos preços do carrinho (só vem quando todos têm preço); só número com até 2 casas vai ao campo.
        valor: valor && /^\d{1,9}(\.\d{1,2})?$/.test(valor) ? valor : undefined,
        categoriaId: categoriaDoMercado(categoriasDespesa),
      }
    : itemDaCasa
      ? {
          descricao: `${itemDaCasa.name} (${itemDaCasa.room})`,
          valor: itemDaCasa.price && itemDaCasa.price > 0 ? itemDaCasa.price.toFixed(2) : undefined,
          categoriaId: categoriasDespesa.find((c) => /casa|moradia/i.test(`${c.nome} ${c.nivel1}`))?.id,
        }
      : // "Detalhar" do + (sempre manda ?escopo): leva o que já foi escolhido. Só preenche; "casal" só com escolha
        // explícita (padrão "eu", D6); a categoria só vale se for da família e servir ao tipo.
        typeof escopo === "string"
        ? {
            descricao: typeof descricao === "string" ? descricao.slice(0, 200) : "",
            valor: typeof valor === "string" && /^\d{1,9}(\.\d{1,2})?$/.test(valor) ? valor : undefined,
            categoriaId: ehUuid(categoria)
              ? categorias.find((c) => c.id === categoria && categoriaServeTipo(c.nivel1, tipoInicial ?? "Despesa"))?.id
              : undefined,
            escopo: escopo === "casal" ? ("casal" as const) : ("member" as const),
            // "Onde foi?" escolhido no modal; a action confere o limite de novo.
            fornecedor: typeof onde === "string" ? onde.trim().slice(0, 200) : undefined,
            // "Faz parte de…?" marcado no modal. O formulário só o mantém se servir à data e ao escopo; a action confere.
            projetoId: ehUuid(projeto) ? projeto : undefined,
            data: typeof data === "string" && dataNaFaixa(data) ? data : undefined,
          }
        : categoriaPedida
          ? { descricao: typeof descricao === "string" ? descricao.slice(0, 60) : "", categoriaId: categoriaPedida }
          : undefined;

  return (
    <LancamentoForm
      categorias={categorias}
      formasPagamento={formasPagamento}
      projetos={projetos ?? []}
      contas={contas ?? []}
      cartoes={cartoes ?? []}
      members={ctx.members}
      meuMembroId={ctx.memberId}
      familia={ctx.householdName}
      sugestoesFornecedor={sugestoesDeTexto((recentes ?? []).map((l) => l.fornecedor))}
      sugestoesCategoria={sugestoesDeCategoria(recentes ?? [])}
      ultimosValores={ultimosValoresPorDescricao(recentes ?? [])}
      action={criarLancamento}
      modelo={modelo ?? undefined}
      inicial={inicial}
      tipoInicial={tipoInicial}
      statusInicial={statusInicial}
      submitLabel="Salvar lançamento"
      titulo={modelo ? "Repetir lançamento" : lista ? "Fechar a compra" : itemDaCasa ? "Lançar a compra" : "Novo lançamento"}
    />
  );
}
