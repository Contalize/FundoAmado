import type { Metadata } from "next";
import Link from "next/link";
import { PawPrint, Receipt } from "lucide-react";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { PageHead } from "@/components/PageHead";
import { ausenteNoBanco } from "@/lib/consulta";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { exigirHousehold } from "@/lib/household";
import { hojeSP, rangeDoMes, periodoAtual } from "@/lib/periodo";
import {
  ESPECIES,
  TIPOS_CUIDADO,
  idadeDoPet,
  msgDoFeito,
  ordenarCuidados,
  prazoDoCuidado,
  rotuloDoFeito,
  type CuidadoPet,
  type Pet,
} from "@/lib/pets";
import { createClient } from "@/lib/supabase/server";
import { criarCuidado, excluirCuidado, excluirPet, marcarCuidadoFeito, salvarPet } from "./actions";

export const metadata: Metadata = { title: "Pets" };

// Campos da ficha: os mesmos para criar e para editar.
function CamposDoPet({ pet, hoje }: { pet?: Pet; hoje: string }) {
  const p = pet?.id ?? "novo";
  return (
    <div className="compra-mais-campos">
      {pet && <input type="hidden" name="id" value={pet.id} />}
      <div>
        <label className="form-label" htmlFor={`pet-nome-${p}`}>
          Nome
        </label>
        <input id={`pet-nome-${p}`} name="nome" className="form-control" defaultValue={pet?.nome} maxLength={40} required autoComplete="off" />
      </div>
      <div>
        <label className="form-label" htmlFor={`pet-especie-${p}`}>
          Espécie
        </label>
        <select id={`pet-especie-${p}`} name="especie" className="form-control" defaultValue={pet?.especie ?? "cao"}>
          {Object.entries(ESPECIES).map(([valor, rotulo]) => (
            <option key={valor} value={valor}>
              {rotulo}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="form-label" htmlFor={`pet-nasc-${p}`}>
          Nascimento <span>(opcional; pode ser aproximado)</span>
        </label>
        <input id={`pet-nasc-${p}`} name="nascido_em" type="date" className="form-control" defaultValue={pet?.nascido_em ?? ""} max={hoje} />
      </div>
      <div>
        <label className="form-label" htmlFor={`pet-peso-${p}`}>
          Peso em kg <span>(opcional)</span>
        </label>
        <input
          id={`pet-peso-${p}`}
          name="peso_kg"
          className="form-control"
          inputMode="decimal"
          defaultValue={pet?.peso_kg != null ? String(pet.peso_kg).replace(".", ",") : ""}
          placeholder="Ex.: 8,5"
          pattern="^\d{1,3}([.,]\d{1,2})?$"
          title="Só o número, ex.: 8,5"
          autoComplete="off"
        />
      </div>
      <button type="submit" className="btn-submit">
        {pet ? "Salvar ficha" : "Adicionar pet"}
      </button>
    </div>
  );
}

export default async function PetsPage() {
  const ctx = await exigirHousehold();
  const supabase = await createClient();
  const hoje = hojeSP();
  const { mes, ano } = periodoAtual();
  const { inicio, fimExclusivo } = rangeDoMes(mes, ano);

  const [resPets, resCuidados, resCategoria, resGasto] = await Promise.all([
    supabase
      .from("pets")
      .select("id, nome, especie, nascido_em, peso_kg")
      .eq("household_id", ctx.householdId)
      .order("created_at")
      .returns<Pet[]>(),
    supabase
      .from("pet_cuidados")
      .select("id, pet_id, tipo, nome, feito_em, proximo_em, intervalo_dias")
      .eq("household_id", ctx.householdId)
      .returns<CuidadoPet[]>(),
    // A categoria "Pets" nasce com a família (0001). Se foi renomeada ou apagada, a linha do gasto não aparece.
    supabase.from("categorias").select("id").eq("household_id", ctx.householdId).eq("nome", "Pets").maybeSingle<{ id: string }>(),
    // Gasto do mês na categoria Pets, no mesmo lote (filtra pelo nome da categoria, sem esperar o id dela). A pessoa vê
    // o que é da família e o que é só dela (RLS), como no Extrato.
    supabase
      .from("lancamentos")
      .select("valor, categorias!inner(nome)")
      .eq("household_id", ctx.householdId)
      .eq("categorias.nome", "Pets")
      .eq("tipo", "Despesa")
      .gte("data", inicio)
      .lt("data", fimExclusivo)
      .returns<{ valor: number }[]>(),
  ]);

  // Antes da 0029 as tabelas não existem: a tela explica em vez de quebrar.
  if (ausenteNoBanco(resPets.error) || ausenteNoBanco(resCuidados.error)) {
    return (
      <>
        <PageHead titulo="Pets" />
        <div className="card empty">
          <PawPrint size={40} className="empty-icon" aria-hidden />
          <p>O espaço dos pets ainda não foi ligado no banco de dados (falta aplicar a migração 0029).</p>
        </div>
      </>
    );
  }
  if (resPets.error) throw resPets.error;
  if (resCuidados.error) throw resCuidados.error;

  const pets = (resPets.data ?? []).map((p) => ({ ...p, peso_kg: p.peso_kg === null ? null : Number(p.peso_kg) }));
  const cuidados = resCuidados.data ?? [];
  const categoriaId = resCategoria.data?.id ?? null;

  const gastoDoMes =
    categoriaId && pets.length > 0 && resGasto.data ? resGasto.data.reduce((s, l) => s + Number(l.valor), 0) : null;

  return (
    <>
      <PageHead titulo="Pets" />

      {pets.length === 0 && (
        <div className="card empty">
          <PawPrint size={40} className="empty-icon" aria-hidden />
          <p>
            Cadastre o pet da casa para acompanhar vacinas, vermífugo, banho e tosa com data, e ver quanto ele custa por
            mês.
          </p>
        </div>
      )}

      {gastoDoMes !== null && (
        <section className="card" aria-label="Gasto do mês com pets">
          <div className="card-title">
            <Receipt size={18} aria-hidden /> Gasto com pets neste mês
          </div>
          <p style={{ fontSize: 26, fontWeight: 800, margin: "4px 0" }}>{fmtBRL(gastoDoMes)}</p>
          <p className="list-meta">Soma dos gastos lançados na categoria Pets (ração, veterinário, banho e tosa).</p>
          <Link href={`/lancamentos/novo?tipo=Despesa&categoria=${categoriaId}`} className="card-link">
            Lançar gasto do pet
          </Link>{" "}
          <Link href={`/lancamentos?categoria=${categoriaId}`} className="card-link">
            Ver no Extrato
          </Link>
        </section>
      )}

      {pets.map((pet) => {
        const doPet = ordenarCuidados(cuidados.filter((c) => c.pet_id === pet.id));
        const idade = idadeDoPet(pet.nascido_em, hoje);
        const resumo = [ESPECIES[pet.especie], idade, pet.peso_kg != null ? `${String(pet.peso_kg).replace(".", ",")} kg` : null]
          .filter(Boolean)
          .join(" · ");
        return (
          <section key={pet.id} className="card" aria-labelledby={`pet-${pet.id}`}>
            <div className="card-title" id={`pet-${pet.id}`}>
              <PawPrint size={18} aria-hidden /> {pet.nome}
            </div>
            <p className="list-meta">{resumo}</p>

            {doPet.length === 0 ? (
              <p className="list-meta" style={{ marginTop: 10 }}>
                Nenhum cuidado registrado. Comece pela última vacina ou pelo próximo banho.
              </p>
            ) : (
              <ul className="compra-lista" style={{ marginTop: 6 }}>
                {doPet.map((c) => {
                  const prazo = prazoDoCuidado(c.proximo_em, hoje);
                  return (
                    <li key={c.id} className="compra-item" style={{ padding: "10px 0", gap: 8, flexWrap: "wrap" }}>
                      <div style={{ flex: 1, minWidth: 180 }}>
                        <div style={{ fontWeight: 600, fontSize: 15, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span>{c.nome}</span>
                          {prazo && (
                            <span className={prazo.nivel === "atrasado" ? "tag-atrasada" : prazo.nivel === "perto" ? "tag-novo" : "list-meta"}>
                              {prazo.texto}
                            </span>
                          )}
                        </div>
                        <div className="list-meta">
                          {[
                            c.proximo_em ? `Próximo: ${fmtDataBR(c.proximo_em)}` : null,
                            c.feito_em ? `Último: ${fmtDataBR(c.feito_em)}` : null,
                            c.intervalo_dias ? `repete a cada ${c.intervalo_dias} ${c.intervalo_dias === 1 ? "dia" : "dias"}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>
                      <ActionButton
                        className="row-action-btn pago"
                        label={rotuloDoFeito(c.tipo)}
                        okMsg={msgDoFeito(c.tipo, c.nome)}
                        action={marcarCuidadoFeito.bind(null, c.id)}
                      />
                      {c.tipo === "racao" && categoriaId && (
                        <Link
                          className="row-action-btn"
                          href={`/lancamentos/novo?tipo=Despesa&categoria=${categoriaId}&descricao=${encodeURIComponent(`${c.nome} de ${pet.nome}`)}`}
                        >
                          Lançar gasto
                        </Link>
                      )}
                      <ActionButton
                        className="row-action-btn excluir"
                        label="Excluir"
                        ariaLabel={`Excluir ${c.nome}`}
                        confirmMsg={`Excluir “${c.nome}” de ${pet.nome}?`}
                        action={excluirCuidado.bind(null, c.id)}
                      />
                    </li>
                  );
                })}
              </ul>
            )}

            <details className="compra-mais" style={{ marginTop: 12 }}>
              <summary>Adicionar cuidado</summary>
              <ActionForm action={criarCuidado.bind(null, pet.id)} resetOnSuccess okMsg="Cuidado salvo." style={{ marginTop: 8 }}>
                <div className="compra-mais-campos">
                  <div>
                    <label className="form-label" htmlFor={`cuid-tipo-${pet.id}`}>
                      Tipo
                    </label>
                    <select id={`cuid-tipo-${pet.id}`} name="tipo" className="form-control" defaultValue="vacina">
                      {TIPOS_CUIDADO.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.rotulo}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="form-label" htmlFor={`cuid-nome-${pet.id}`}>
                      Nome <span>(opcional, ex.: V10, Antirrábica)</span>
                    </label>
                    <input id={`cuid-nome-${pet.id}`} name="nome" className="form-control" maxLength={60} autoComplete="off" />
                  </div>
                  <div>
                    <label className="form-label" htmlFor={`cuid-feito-${pet.id}`}>
                      Feito em <span>(última vez)</span>
                    </label>
                    <input id={`cuid-feito-${pet.id}`} name="feito_em" type="date" className="form-control" max={hoje} />
                  </div>
                  <div>
                    <label className="form-label" htmlFor={`cuid-prox-${pet.id}`}>
                      Próximo em <span>(se já tem data marcada)</span>
                    </label>
                    <input id={`cuid-prox-${pet.id}`} name="proximo_em" type="date" className="form-control" />
                  </div>
                  <div>
                    <label className="form-label" htmlFor={`cuid-int-${pet.id}`}>
                      Repete a cada quantos dias <span>(opcional)</span>
                    </label>
                    <input
                      id={`cuid-int-${pet.id}`}
                      name="intervalo_dias"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={1100}
                      className="form-control"
                      placeholder="Ex.: 30"
                    />
                    <p className="form-hint">
                      Em branco, vacina repete em 365 dias, vermífugo em 90 e ração em 30; os outros não repetem. É uma
                      sugestão: confirme vacina e vermífugo com o veterinário. Só o intervalo já basta: a conta começa hoje.
                    </p>
                  </div>
                  <button type="submit" className="btn-submit">
                    Salvar cuidado
                  </button>
                </div>
              </ActionForm>
            </details>

            <details className="compra-mais">
              <summary>Editar ficha de {pet.nome}</summary>
              <ActionForm action={salvarPet} okMsg="Ficha salva." style={{ marginTop: 8 }}>
                <CamposDoPet pet={pet} hoje={hoje} />
              </ActionForm>
              <ActionButton
                className="row-action-btn excluir"
                label={`Excluir ${pet.nome}`}
                confirmMsg={`Excluir ${pet.nome} e todos os cuidados registrados? Os gastos já lançados continuam no Extrato.`}
                action={excluirPet.bind(null, pet.id)}
              />
            </details>
          </section>
        );
      })}

      <section className="card">
        <details className="compra-mais" open={pets.length === 0}>
          <summary>{pets.length === 0 ? "Cadastrar pet" : "Adicionar outro pet"}</summary>
          <ActionForm action={salvarPet} resetOnSuccess okMsg="Pet adicionado." style={{ marginTop: 8 }}>
            <CamposDoPet hoje={hoje} />
          </ActionForm>
        </details>
      </section>
    </>
  );
}
