import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { exigirHousehold } from "@/lib/household";
import { unwrap } from "@/lib/consulta";
import { GRUPOS_CATEGORIA, ehGrupoCategoria, nomeCurto, porCategoria, sugeridasQueFaltam } from "@/lib/cadastros";
import { AdicionarSugeridas } from "@/components/AdicionarSugeridas";
import { ActionForm } from "@/components/ActionForm";
import { LinhaCadastro } from "@/components/LinhaCadastro";
import { PageHead } from "@/components/PageHead";
import type { Categoria } from "@/lib/supabase/types";
import { criarCategoria, excluirCategoria, renomearCategoria } from "../cadastros-actions";

export const metadata: Metadata = { title: "Categorias" };

type Cat = Pick<Categoria, "id" | "nome" | "nivel1" | "nivel2">;

// Fixa e variável ficam juntas em "Despesas": Moradia tem as duas (Condomínio e Manutenção), e é a categoria que se
// procura, não o tipo. O tipo aparece em cada subcategoria.
const SECOES: { titulo: string; serve: (nivel1: string) => boolean }[] = [
  { titulo: "Despesas", serve: (n) => n === "Despesa Fixa" || n === "Despesa Variável" },
  { titulo: "Investimentos", serve: (n) => n === "Investimento" },
  { titulo: "Receitas", serve: (n) => n === "Receita" },
  // Categoria de um tipo que o app não conhece (dado antigo): aparece, mas não some da lista.
  { titulo: "Outros", serve: (n) => !ehGrupoCategoria(n) },
];

// Tipo que a subcategoria nova sugere: o mais comum dentro da categoria (em Moradia, Fixa).
function tipoMaisComum(itens: Cat[]): string {
  const contagem = new Map<string, number>();
  for (const c of itens) contagem.set(c.nivel1, (contagem.get(c.nivel1) ?? 0) + 1);
  return [...contagem.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

export default async function CategoriasPage() {
  const ctx = await exigirHousehold();
  const supabase = await createClient();
  const categorias = unwrap(
    await supabase
      .from("categorias")
      .select("id, nome, nivel1, nivel2")
      .eq("household_id", ctx.householdId)
      .order("nome")
      .returns<Cat[]>(),
  );

  const secoes = SECOES.map((s) => ({
    titulo: s.titulo,
    despesas: s.titulo === "Despesas",
    grupos: porCategoria(categorias.filter((c) => s.serve(c.nivel1))),
  })).filter((s) => s.grupos.length > 0);
  const faltam = sugeridasQueFaltam(categorias).map((c) => nomeCurto(c.nome));

  return (
    <>
      <Link href="/conta" className="voltar">
        <ChevronLeft size={18} aria-hidden /> Conta
      </Link>
      <PageHead titulo="Categorias" />

      {faltam.length > 0 && <AdicionarSugeridas faltam={faltam} />}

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
              Para uma subcategoria (ex.: Jardim dentro de Moradia), use “+ Subcategoria” na própria categoria.
            </p>
          </div>
          <button type="submit" className="btn-submit">
            Criar categoria
          </button>
        </ActionForm>
      </details>

      {secoes.map((s) => (
        <div key={s.titulo}>
          <div className="section-title">{s.titulo}</div>
          {s.grupos.map((g) => {
            const tipo = tipoMaisComum(g.itens);
            const idNome = `sub-${s.titulo}-${g.categoria}`;
            return (
              <div className="card" key={g.categoria}>
                <div className="card-title">{g.categoria}</div>
                {g.itens.map((c) => (
                  <LinhaCadastro
                    key={c.id}
                    nome={nomeCurto(c.nome)}
                    detalhe={s.despesas ? (c.nivel1 === "Despesa Fixa" ? "Fixa" : "Variável") : undefined}
                    renomear={renomearCategoria.bind(null, c.id)}
                    excluir={excluirCategoria.bind(null, c.id)}
                  />
                ))}
                {/* Em "Outros" o tipo não é um dos 4 que o app entende: a action recusaria a subcategoria. */}
                {ehGrupoCategoria(tipo) && (
                <details className="ver-mais">
                  <summary>+ Subcategoria em {g.categoria}</summary>
                  <ActionForm action={criarCategoria} resetOnSuccess>
                    <input type="hidden" name="pai" value={g.categoria} />
                    <div className="form-group">
                      <label className="form-label" htmlFor={idNome}>
                        Nome
                      </label>
                      <input id={idNome} name="nome" required maxLength={60} className="form-control" placeholder="Ex.: Jardim" />
                    </div>
                    {s.despesas ? (
                      <div className="form-group">
                        <label className="form-label" htmlFor={`${idNome}-tipo`}>
                          Tipo
                        </label>
                        <select id={`${idNome}-tipo`} name="grupo" className="form-control" defaultValue={tipo}>
                          <option value="Despesa Fixa">Despesa Fixa (todo mês)</option>
                          <option value="Despesa Variável">Despesa Variável</option>
                        </select>
                      </div>
                    ) : (
                      <input type="hidden" name="grupo" value={tipo} />
                    )}
                    <button type="submit" className="btn-submit">
                      Criar em {g.categoria}
                    </button>
                  </ActionForm>
                </details>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </>
  );
}
