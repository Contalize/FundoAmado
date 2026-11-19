import Link from "next/link";
import { ArrowRight, Scale } from "lucide-react";
import { ActionButton } from "@/components/ActionButton";
import { ActionForm } from "@/components/ActionForm";
import { excluirAcerto, registrarAcerto, salvarPartes } from "@/app/(app)/lancamentos/divisao/actions";
import { fmtBRL, fmtDataBR, MONTH_NAMES } from "@/lib/format";
import { hojeSP } from "@/lib/periodo";
import { sugerirAcertosGrupo, type DespesaDivisao, type MembroDivisao, type ResultadoDivisao } from "@/lib/divisao";
import type { Recorrente } from "@/lib/supabase/types";

interface Props {
  resultado: ResultadoDivisao;
  membros: MembroDivisao[];
  nomeDaCategoria: Map<string, string>;
  semPagador: DespesaDivisao[];
  fixosSemPagador: Pick<Recorrente, "id" | "descricao">[];
  mes: number;
  ano: number;
  // Gastos só seus do mês em categorias onde a casa também gasta (indício de "De quem é" esquecido em "eu").
  seusComCaraDeCasal?: { qtd: number; total: number };
}

const pct = (p: number) => `${p.toLocaleString("pt-BR")}%`;

// A divisão da casa (R12). Tom neutro (Ψ8): o app mostra a conta e o caminho para equilibrar, sem cobrar ninguém.
export function PainelDivisao({ resultado, membros, nomeDaCategoria, semPagador, fixosSemPagador, mes, ano, seusComCaraDeCasal }: Props) {
  const { total, porMembro, porCategoria, partes, saldo, sugestao, equilibrado, acertosDoMes } = resultado;
  const nomes = new Map(membros.map((m) => [m.id, m.nome]));
  const nome = (id: string) => nomes.get(id) ?? "Alguém";
  const mesAno = `${MONTH_NAMES[mes - 1].toLowerCase()} de ${ano}`;
  const maiorBarra = Math.max(...porMembro.flatMap((m) => [m.pagou, m.parte]), 0.01);
  const largura = (v: number) => ({ width: `${((v / maiorBarra) * 100).toFixed(0)}%` });
  // Para 2, 3 (trisal) ou N pessoas: calcula os acertos exatos com mínimo de transferências.
  const sugestoesGrupo = sugerirAcertosGrupo(membros, saldo);
  const porSaldo = [...membros].sort((a, b) => saldo[a.id] - saldo[b.id]);
  const proposta = sugestao ?? sugestoesGrupo[0] ?? { de: porSaldo[0].id, para: porSaldo[porSaldo.length - 1].id, valor: null };

  const seus = seusComCaraDeCasal && seusComCaraDeCasal.qtd > 0 ? seusComCaraDeCasal : null;

  return (
    <>
      {seus && (
        <div className="card">
          <p className="list-meta" style={{ margin: 0 }}>
            {seus.qtd} {seus.qtd === 1 ? "conta estrutural sua" : "contas estruturais suas"} ({fmtBRL(seus.total)}) em {mesAno}{" "}
            {seus.qtd === 1 ? "está" : "estão"} em categoria da casa (ex.: água, luz, moradia) e {seus.qtd === 1 ? "ficou" : "ficaram"} só
            com você, fora do rateio. Gastos privados (como restaurante com amigos) nunca entram aqui.
          </p>
          <Link href={`/lancamentos?mes=${mes}&ano=${ano}`} className="card-link">
            Ver no Extrato <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
      )}
      <div className="card">
        <div className="card-title">
          <Scale size={18} aria-hidden />
          {equilibrado ? "Está equilibrado" : "Para equilibrar"}
        </div>
        {sugestoesGrupo.map((s, idx) => (
          <div key={`${s.de}-${s.para}-${idx}`} className="bar-head">
            <span className="bar-head-nome">
              {nome(s.de)} → {nome(s.para)}
            </span>
            <span className="bar-head-valor">{fmtBRL(s.valor)}</span>
          </div>
        ))}
        {!sugestao &&
          !equilibrado &&
          membros.map((m) => (
            <div key={m.id} className="bar-head">
              <span className="bar-head-nome">{m.nome}</span>
              <span className="bar-head-valor">
                {saldo[m.id] === 0
                  ? "em dia"
                  : `${fmtBRL(Math.abs(saldo[m.id]))} ${saldo[m.id] > 0 ? "a mais" : "a menos"} que a parte`}
              </span>
            </div>
          ))}
        <p className="list-meta">Conta de tudo o que a casa pagou até {mesAno}, com os acertos já descontados.</p>

        {!equilibrado && (
          <ActionForm
            key={`${proposta.de}-${proposta.para}-${proposta.valor}`}
            action={registrarAcerto}
            style={{ marginTop: 12 }}
          >
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div className="form-group">
                <span className="form-label">Quem passou</span>
                <div className="chips" role="radiogroup" aria-label="Quem passou">
                  {membros.map((m) => (
                    <label key={m.id} className="chip">
                      <input type="radio" name="de" value={m.id} defaultChecked={m.id === proposta.de} />
                      <span>{m.nome}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="form-group">
                <span className="form-label">Para quem</span>
                <div className="chips" role="radiogroup" aria-label="Para quem">
                  {membros.map((m) => (
                    <label key={m.id} className="chip">
                      <input type="radio" name="para" value={m.id} defaultChecked={m.id === proposta.para} />
                      <span>{m.nome}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="acerto-valor">
                  Valor (R$)
                </label>
                <input
                  id="acerto-valor"
                  name="valor"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  required
                  defaultValue={proposta.valor?.toFixed(2).replace(".", ",")}
                  className="form-control"
                />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="acerto-data">
                  Data
                </label>
                <input
                  id="acerto-data"
                  name="data"
                  type="date"
                  required
                  defaultValue={hojeSP()}
                  className="form-control"
                />
              </div>
            </div>
            <button type="submit" className="btn-submit" style={{ marginTop: 0 }}>
              Registrar acerto
            </button>
          </ActionForm>
        )}

        {acertosDoMes.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <div className="form-label">Acertos de {mesAno}</div>
            {acertosDoMes.map((a) => (
              <div key={a.id} className="list-row">
                <div className="list-main">
                  <div className="list-title">
                    {nome(a.de_membro)} → {nome(a.para_membro)}
                  </div>
                  <div className="list-meta">{fmtDataBR(a.data)}</div>
                </div>
                <div className="list-side">
                  <span className="list-amount">{fmtBRL(a.valor)}</span>
                  <ActionButton
                    label="Excluir"
                    confirmMsg={`Excluir o acerto de ${fmtBRL(a.valor)} de ${nome(a.de_membro)} para ${nome(a.para_membro)}? Ele sai da conta; o registro fica no histórico.`}
                    action={excluirAcerto.bind(null, a.id)}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">
          Despesas da casa em {mesAno}
          <span className="card-title-extra">{fmtBRL(total)}</span>
        </div>
        {total === 0 ? (
          <p className="list-meta">Nenhuma despesa da casa paga e com quem pagou neste mês.</p>
        ) : (
          <>
            <p className="list-meta">Barra forte: quanto cada um pagou. Barra clara: a parte de cada um pela regra.</p>
            {porMembro.map((m, i) => (
              <div key={m.id} className="bar-row">
                <div className="bar-head">
                  <span className="bar-head-nome">{m.nome}</span>
                  <span className="bar-head-valor">
                    pagou {fmtBRL(m.pagou)} <span>· parte {fmtBRL(m.parte)}</span>
                  </span>
                </div>
                <div className="budget-bar">
                  <div className={`budget-fill membro-${i % 3}`} style={largura(m.pagou)} />
                </div>
                <div className="budget-bar" style={{ marginTop: 4 }}>
                  <div className={`budget-fill membro-${i % 3}`} style={{ ...largura(m.parte), opacity: 0.4 }} />
                </div>
              </div>
            ))}
          </>
        )}
      </div>

      {porCategoria.length > 0 && (
        <div className="card">
          <div className="card-title">Por categoria</div>
          <p className="list-meta">Quanto custou cada tipo de despesa da casa e quem pagou.</p>
          {porCategoria.map((c) => (
            <div key={c.categoria_id ?? "sem"} className="list-row">
              <div className="list-main">
                <div className="list-title">
                  {(c.categoria_id && nomeDaCategoria.get(c.categoria_id)) || "Sem categoria"}
                </div>
                <div className="list-meta">
                  {membros
                    .filter((m) => c.porMembro[m.id] > 0)
                    .map((m) => `${m.nome} ${fmtBRL(c.porMembro[m.id])}`)
                    .join(" · ")}
                </div>
              </div>
              <span className="list-amount">{fmtBRL(c.total)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <div className="card-title">
          {resultado.regra === "iguais"
            ? "Regra: partes iguais"
            : `Regra: combinada · ${membros.map((m) => `${m.nome} ${pct(partes[m.id])}`).join(" · ")}`}
        </div>
        <p className="list-meta">O app calcula só dinheiro; o que cada um faz pela casa também conta.</p>
        {/* A key fecha o "Mudar" depois de salvar (a regra nova muda a key). */}
        <details key={Object.values(partes).join("-")} className="ver-mais">
          <summary>Mudar</summary>
          <ActionForm action={salvarPartes}>
            {membros.map((m) => (
              <div key={m.id} className="form-group">
                <label className="form-label" htmlFor={`parte-${m.id}`}>
                  Parte de {m.nome} (%)
                </label>
                <input
                  id={`parte-${m.id}`}
                  name={`parte_${m.id}`}
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  inputMode="decimal"
                  required
                  defaultValue={partes[m.id]}
                  className="form-control"
                />
              </div>
            ))}
            <p className="list-meta">
              A regra nova vale para todo o saldo, inclusive o dos meses anteriores. As partes somam 100%.
            </p>
            <button type="submit" className="btn-submit">
              Salvar regra
            </button>
          </ActionForm>
        </details>
      </div>

      <div className="card">
        <div className="card-title">Fora da conta</div>
        {semPagador.length === 0 && fixosSemPagador.length === 0 && (
          <p className="list-meta">Todas as despesas da casa deste mês têm quem pagou.</p>
        )}
        {semPagador.length > 0 && (
          <>
            <p className="list-meta">
              {semPagador.length === 1
                ? "1 despesa da casa sem quem pagou"
                : `${semPagador.length} despesas da casa sem quem pagou`}{" "}
              ({fmtBRL(resultado.semPagador.total)}). Entram na conta quando alguém disser quem pagou.
            </p>
            {semPagador.map((d) => (
              <div key={d.id} className="list-row">
                <div className="list-main">
                  <div className="list-title">{d.descricao}</div>
                  <div className="list-meta">{fmtDataBR(d.data)}</div>
                </div>
                <div className="list-side">
                  <span className="list-amount">{fmtBRL(d.valor)}</span>
                  <Link
                    href={`/lancamentos/${d.id}/editar?voltar=${encodeURIComponent(`/lancamentos/divisao?mes=${mes}&ano=${ano}`)}`}
                    className="row-action-btn"
                    aria-label={`Dizer quem pagou ${d.descricao}`}
                  >
                    Editar
                  </Link>
                </div>
              </div>
            ))}
          </>
        )}
        {fixosSemPagador.length > 0 && (
          <>
            <p className="list-meta" style={{ marginTop: 12 }}>
              Fixos da casa sem “quem paga”: {fixosSemPagador.map((f) => f.descricao).join(", ")}. Quando forem lançados,
              entram sem pagador.
            </p>
            <Link href="/orcamento?aba=fixos" className="card-link">
              Definir nos Fixos <ArrowRight size={16} aria-hidden />
            </Link>
          </>
        )}
        <p className="list-meta" style={{ marginTop: 12 }}>
          Se o Pix de um acerto também veio no extrato importado, desmarque-o na importação ou exclua o lançamento:
          senão ele conta duas vezes.
        </p>
      </div>
    </>
  );
}
