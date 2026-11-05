import Link from "next/link";
import { ArrowRight, CalendarClock, Check, ChevronRight, ListChecks, Scale, TrendingUp } from "lucide-react";
import { ActionButton } from "@/components/ActionButton";
import { Progresso } from "@/components/projetos/Progresso";
import { marcarComoPago } from "@/app/(app)/lancamentos/actions";
import { mudarStatus } from "@/app/(app)/tarefas/actions";
import { fmtBRL } from "@/lib/format";
import type { PainelDoProjeto } from "@/lib/projetos";

const pct = (parte: number, todo: number) => Math.round((parte / todo) * 100);

function EMais({ n, href }: { n: number; href: string }) {
  if (n === 0) return null;
  return (
    <Link href={href} className="card-link">
      e mais {n} <ArrowRight size={16} aria-hidden />
    </Link>
  );
}

// Topo da página do projeto (Fase 3): o que precisa de vocês agora. Bloco vazio some; tudo vazio vira uma linha.
// Pago e Concluir são as mesmas ações do Início e de Tarefas (elas revalidam, e esta página volta atualizada).
export function PainelDeDecisao({ painel, projetoId }: { painel: PainelDoProjeto; projetoId: string }) {
  const { decidir, vence, tarefas, progresso } = painel;
  if (!decidir.itens.length && !vence.itens.length && !tarefas.itens.length && !progresso) {
    return (
      <p className="list-meta" style={{ margin: "0 2px 12px" }}>
        Nada para decidir agora.
      </p>
    );
  }
  const aba = (a: string) => `/projetos/${projetoId}?aba=${a}`;

  return (
    <div className="painel-projeto">
      {decidir.itens.length > 0 && (
        <div className="card">
          <div className="card-title">
            <Scale size={18} aria-hidden />
            Para decidir
          </div>
          {decidir.itens.map((d) => (
            <Link key={d.cotacao} href={`${aba("fornecedores")}#item-${d.cotacao}`} className="list-row">
              <div className="list-main">
                <div className="list-title">{d.item}</div>
                <div className="list-meta">{d.detalhe}</div>
              </div>
              <ChevronRight size={18} aria-hidden />
            </Link>
          ))}
          <EMais n={decidir.mais} href={aba("fornecedores")} />
        </div>
      )}

      {vence.itens.length > 0 && (
        <div className="card">
          <div className="card-title">
            <CalendarClock size={18} aria-hidden />
            Vence
            <span className="card-title-extra">{fmtBRL(vence.total)}</span>
          </div>
          {/* Sem vermelho nem selo de atraso (Ψ8): a data diz, e o Pago resolve ali mesmo. */}
          {vence.itens.map((v) => (
            <div key={v.id} className="list-row venc">
              <div className="list-main">
                <div className="list-title">{v.descricao}</div>
                <div className="list-meta">{v.detalhe}</div>
              </div>
              <div className="list-side">
                <span className="list-amount">{fmtBRL(v.valor)}</span>
                <ActionButton
                  className="row-action-btn pago"
                  ariaLabel={`Marcar ${v.descricao} como paga`}
                  label={
                    <>
                      <Check size={16} aria-hidden /> Marcar pago
                    </>
                  }
                  action={marcarComoPago.bind(null, v.id)}
                />
              </div>
            </div>
          ))}
          <EMais n={vence.mais} href={aba("lancamentos")} />
        </div>
      )}

      {tarefas.itens.length > 0 && (
        <div className="card">
          <div className="card-title">
            <ListChecks size={18} aria-hidden />
            Próximas tarefas
          </div>
          {tarefas.itens.map((t) => (
            <div key={t.id} className="list-row">
              <div className="list-main">
                <div className="list-title">{t.titulo}</div>
                <div className="list-meta">{t.detalhe}</div>
              </div>
              <ActionButton
                className="row-action-btn pago"
                ariaLabel={`Concluir ${t.titulo}`}
                label="Concluir"
                action={mudarStatus.bind(null, t.id, "Concluída")}
              />
            </div>
          ))}
          <EMais n={tarefas.mais} href="/tarefas" />
        </div>
      )}

      {progresso && (
        <div className="card">
          <div className="card-title">
            <TrendingUp size={18} aria-hidden />
            Progresso
          </div>
          {progresso.tarefas > 0 && (
            <div className="bar-row">
              <div className="bar-head">
                <span className="bar-head-nome">
                  {progresso.feitas} de {progresso.tarefas} {progresso.tarefas === 1 ? "tarefa feita" : "tarefas feitas"}
                </span>
                <span className="bar-head-valor">{pct(progresso.feitas, progresso.tarefas)}%</span>
              </div>
              <Progresso pct={pct(progresso.feitas, progresso.tarefas)} />
            </div>
          )}
          {/* Passar do orçamento aparece no % (acima de 100), sem pintar de vermelho (Ψ8). */}
          {progresso.contratado !== null && (
            <div className="bar-row">
              <div className="bar-head">
                <span className="bar-head-nome">
                  Contratado {fmtBRL(progresso.contratado)}
                  {progresso.orcamento > 0 && ` de ${fmtBRL(progresso.orcamento)} do orçamento`}
                </span>
                {progresso.orcamento > 0 && (
                  <span className="bar-head-valor">{pct(progresso.contratado, progresso.orcamento)}%</span>
                )}
              </div>
              {progresso.orcamento > 0 && <Progresso pct={pct(progresso.contratado, progresso.orcamento)} />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
