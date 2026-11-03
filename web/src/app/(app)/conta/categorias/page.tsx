import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { unwrap } from "@/lib/consulta";
import { GRUPOS_CATEGORIA, ehGrupoCategoria } from "@/lib/cadastros";
import { ActionForm } from "@/components/ActionForm";
import { LinhaCadastro } from "@/components/LinhaCadastro";
import { PageHead } from "@/components/PageHead";
import type { Categoria } from "@/lib/supabase/types";
import { criarCategoria, excluirCategoria, renomearCategoria } from "../cadastros-actions";

export const metadata: Metadata = { title: "Categorias" };

export default async function CategoriasPage() {
  const ctx = await exigirHousehold();
  const supabase = await createClient();
  const categorias = unwrap(
    await supabase
      .from("categorias")
      .select("id, nome, nivel1, nivel2")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<Pick<Categoria, "id" | "nome" | "nivel1" | "nivel2">[]>(),
  );

  const grupos = [
    ...GRUPOS_CATEGORIA.map((g) => ({ nome: g as string, itens: categorias.filter((c) => c.nivel1 === g) })),
    // Categoria de um grupo que o app não conhece (dado antigo): aparece, mas não some da lista.
    { nome: "Outros grupos", itens: categorias.filter((c) => !ehGrupoCategoria(c.nivel1)) },
  ].filter((g) => g.itens.length > 0);

  return (
    <>
      <Link href="/conta" className="voltar">
        <ChevronLeft size={18} aria-hidden /> Conta
      </Link>
      <PageHead titulo="Categorias" />

      <details className="card">
        <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>Nova categoria</summary>
        <ActionForm action={criarCategoria} resetOnSuccess style={{ marginTop: 14 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="cat-nome">
              Nome
            </label>
            <input id="cat-nome" name="nome" required maxLength={60} className="form-control" placeholder="Ex.: Pets, Presentes" />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="cat-grupo">
              Tipo
            </label>
            <select id="cat-grupo" name="grupo" className="form-control" defaultValue="Despesa Variável">
              {GRUPOS_CATEGORIA.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <p className="form-hint">
              O tipo define onde ela aparece: Receita só em receitas; os demais, nas despesas. Depois de criada, o tipo não muda.
            </p>
          </div>
          <button type="submit" className="btn-submit">
            Criar categoria
          </button>
        </ActionForm>
      </details>

      {grupos.map((g) => (
        <div key={g.nome}>
          <div className="section-title">{g.nome}</div>
          <div className="card">
            {g.itens.map((c) => (
              <LinhaCadastro
                key={c.id}
                nome={c.nome}
                detalhe={c.nivel2 !== c.nome ? c.nivel2 : undefined}
                renomear={renomearCategoria.bind(null, c.id)}
                excluir={excluirCategoria.bind(null, c.id)}
              />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
