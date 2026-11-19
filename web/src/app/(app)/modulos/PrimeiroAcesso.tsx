"use client";

import { useActionState, useState } from "react";
import type { ActionResult } from "@/lib/actions";
import { ANCORA_DO_MODELO } from "@/lib/modelos";
import { FIXOS_SUGERIDOS, MOMENTOS, DIA_PADRAO } from "@/lib/primeiro-acesso";
import { sair } from "@/lib/sessao";
import { concluirPrimeiroAcesso } from "./actions";

const initial: ActionResult = { error: null };

// Primeiro acesso: três perguntas no lugar da lista de módulos (decisão de 12/11/2026). Nada vem marcado: quem só toca
// em "Começar" fica com as finanças e liga o resto depois em Mais.
export function PrimeiroAcesso({
  membros,
  comDivisao,
  fixosJaCadastrados,
  modelosAtivos,
}: {
  membros: { id: string; nome: string }[];
  comDivisao: boolean;
  fixosJaCadastrados: string[];
  modelosAtivos: string[];
}) {
  const [state, formAction, pending] = useActionState(concluirPrimeiroAcesso, initial);
  const [momentos, setMomentos] = useState<Set<string>>(new Set());
  const [fixos, setFixos] = useState<Set<string>>(new Set());
  const [divisao, setDivisao] = useState("");
  const alternar = (atual: Set<string>, id: string) => {
    const novo = new Set(atual);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    return novo;
  };
  const fixosParaPerguntar = FIXOS_SUGERIDOS.filter((f) => !fixosJaCadastrados.includes(f.id));
  let n = 0;

  return (
    <form action={formAction} onReset={(e) => e.preventDefault()} className="form-estreito">
      <p className="modulos-intro">
        Três perguntas rápidas para o app já começar arrumado. Vale só para você, e dá para mudar tudo depois em{" "}
        <strong>Mais</strong>.
      </p>

      <h2 className="primeiro-secao">{++n}. Em que momento vocês estão?</h2>
      <p className="modulos-intro">Marque quantos quiser.</p>
      <div className="modulos-opcoes">
        {MOMENTOS.map((m) => {
          const jaTem = m.modelo !== null && modelosAtivos.includes(m.modelo);
          const pedeData = m.modelo !== null && !jaTem && momentos.has(m.id);
          return (
            <div key={m.id}>
              <label className="modulo-opcao">
                <input
                  type="checkbox"
                  name="momento"
                  value={m.id}
                  checked={momentos.has(m.id)}
                  onChange={() => setMomentos((a) => alternar(a, m.id))}
                />
                <span>
                  <span className="modulo-opcao-nome">{m.rotulo}</span>
                  <span className="modulo-opcao-desc">
                    {jaTem ? "A família já tem esse projeto: só liga o que ele usa." : `Liga ${m.liga}.`}
                  </span>
                </span>
              </label>
              {pedeData && m.modelo && (
                <div className="primeiro-detalhe">
                  <label className="form-label" htmlFor={`data_${m.id}`}>
                    {ANCORA_DO_MODELO[m.modelo]} <span>(as tarefas contam para trás a partir dela)</span>
                  </label>
                  <input id={`data_${m.id}`} name={`data_${m.id}`} type="date" className="form-control" required />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {comDivisao && (
        <>
          <h2 className="primeiro-secao">{++n}. Como vocês dividem as contas da casa?</h2>
          <div className="modulos-opcoes">
            {[
              { id: "metade", nome: "Metade cada", desc: "Cada um paga a mesma parte do que é da família." },
              {
                id: "proporcional",
                nome: "Proporcional à renda",
                desc: "Ex.: quem ganha R$ 6.000 e quem ganha R$ 4.000 → 60% e 40%.",
              },
              {
                id: "cada_um",
                nome: "Cada um paga o seu",
                desc: "Os gastos novos já começam como só seus; marque Família só no que for dividido.",
              },
            ].map((o) => (
              <label key={o.id} className="modulo-opcao">
                <input type="radio" name="divisao" value={o.id} checked={divisao === o.id} onChange={() => setDivisao(o.id)} />
                <span>
                  <span className="modulo-opcao-nome">{o.nome}</span>
                  <span className="modulo-opcao-desc">{o.desc}</span>
                </span>
              </label>
            ))}
            {divisao === "proporcional" && (
              <div className="primeiro-detalhe">
                {membros.map((m) => (
                  <label key={m.id} className="form-label">
                    {m.nome} (%)
                    <input
                      name={`parte_${m.id}`}
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      inputMode="decimal"
                      className="form-control"
                      required
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {fixosParaPerguntar.length > 0 && (
        <>
          <h2 className="primeiro-secao">{++n}. Quais contas fixas vocês têm?</h2>
          <p className="modulos-intro">
            Elas entram sozinhas todo mês, até 7 dias antes do vencimento, e já contam na sobra. Luz e água podem ir pela
            média.
          </p>
          <div className="modulos-opcoes">
            {fixosParaPerguntar.map((f) => (
              <div key={f.id}>
                <label className="modulo-opcao">
                  <input
                    type="checkbox"
                    name="fixo"
                    value={f.id}
                    checked={fixos.has(f.id)}
                    onChange={() => setFixos((a) => alternar(a, f.id))}
                  />
                  <span>
                    <span className="modulo-opcao-nome">{f.descricao}</span>
                    <span className="modulo-opcao-desc">{f.daFamilia ? "Da família" : "Só seu"}</span>
                  </span>
                </label>
                {fixos.has(f.id) && (
                  <div className="primeiro-detalhe">
                    <label className="form-label">
                      Valor (R$)
                      <input
                        name={`valor_${f.id}`}
                        type="text"
                        inputMode="decimal"
                        placeholder="0,00"
                        className="form-control"
                        required
                      />
                    </label>
                    <label className="form-label">
                      Vence todo dia
                      <input
                        name={`dia_${f.id}`}
                        type="number"
                        min={1}
                        max={31}
                        placeholder={String(DIA_PADRAO)}
                        className="form-control"
                      />
                    </label>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {state.error && (
        <p className="login-error" role="alert">
          {state.error}
        </p>
      )}

      <button type="submit" className="btn-submit" disabled={pending}>
        {pending ? "Preparando..." : "Começar"}
      </button>

      {/* O proxy traz toda página para cá (até /conta e /login) até a escolha ser salva: se salvar falhar, sair é a saída. */}
      <p className="login-switch">
        <button type="submit" formAction={sair} formNoValidate className="login-switch-link">
          Sair
        </button>
      </p>
    </form>
  );
}
