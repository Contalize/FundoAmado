"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { FileUp, CircleAlert, Check } from "lucide-react";
import type { Categoria, FormaPagamento } from "@/lib/supabase/types";
import {
  categoriaServeTipo,
  categoriaSugerida,
  normalizarDescricao,
  type SugestoesCategoria,
} from "@/lib/lancamentos";
import {
  decodificarExtrato,
  inverterTipos,
  lerExtrato,
  resumirLinhas,
  type LinhaImportada,
  type ResultadoImportacao,
  type TipoImportado,
} from "@/lib/importar";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import { ConfirmButton } from "@/components/ConfirmButton";
import { chamarAction } from "@/lib/chamar-action";
import { extratoDoMes } from "@/lib/periodo";
import { Chips } from "./Chips";
import { LinhaDaPrevia } from "./LinhaDaPrevia";
import { chavesJaImportadas, desfazerImportacao, importarLancamentos, type LancamentoManual } from "@/app/(app)/lancamentos/importar-actions";

interface Props {
  categorias: Categoria[];
  formasPagamento: FormaPagamento[];
  sugestoes: SugestoesCategoria;
  // false antes da migration 0015 (falta a coluna que impede importar duas vezes).
  disponivel: boolean;
}

const TAMANHO_MAXIMO = 5 * 1024 * 1024; // 5 MB: um extrato de texto é bem menor que isso

type Responsavel = "eu" | "casal";

// Identifica um lançamento por data, centavos e tipo: o que o banco informa e o que se digita à mão têm em comum.
const chaveManual = (l: Pick<LancamentoManual, "data" | "valor" | "tipo">) => `${l.data}|${Math.round(l.valor * 100)}|${l.tipo}`;

// Importar extrato: escolhe o arquivo, confere a prévia (categoria sugerida pelo histórico, o que já foi
// importado vem desmarcado) e grava de uma vez. "Desfazer importação" apaga só aquele lote.
export function ImportarExtrato({ categorias, formasPagamento, sugestoes, disponivel }: Props) {
  const [pending, startTransition] = useTransition();
  const entrada = useRef<HTMLInputElement>(null);

  const [nomeArquivo, setNomeArquivo] = useState<string | null>(null);
  const [lidas, setLidas] = useState<LinhaImportada[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [jaExistem, setJaExistem] = useState<Set<string>>(new Set());
  // Lançamentos digitados à mão no período: a linha igual vem desmarcada (possível duplicata) até a pessoa marcar.
  const [manuais, setManuais] = useState<Set<string>>(new Set());
  const [confirmadas, setConfirmadas] = useState<Set<string>>(new Set());
  const [inverter, setInverter] = useState(false);
  const [desmarcadas, setDesmarcadas] = useState<Set<string>>(new Set());
  const [escolhidas, setEscolhidas] = useState<Record<string, string>>({}); // chave → categoria escolhida à mão
  const [formaId, setFormaId] = useState("");
  const [resp, setResp] = useState<Responsavel>("eu");
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResultadoImportacao | null>(null);
  // O Extrato do mês do arquivo (a prévia some ao importar, então guarda antes).
  const [extratoDoImportado, setExtratoDoImportado] = useState("/lancamentos");
  const [desfeitas, setDesfeitas] = useState<number | null>(null);

  const linhas = useMemo(() => (inverter ? inverterTipos(lidas) : lidas), [inverter, lidas]);

  // Categoria que cada linha usaria: a escolhida à mão (se ainda serve ao tipo), a que o histórico associa à
  // descrição, ou uma genérica ("Outros" nas despesas, "Receita - Extra" nas receitas).
  const categoriaPadrao = useMemo(() => {
    const serve = (tipo: TipoImportado) => categorias.filter((c) => categoriaServeTipo(c.nivel1, tipo));
    const generica = (tipo: TipoImportado) => {
      const lista = serve(tipo);
      const nome = tipo === "Despesa" ? "outros" : "receita - extra";
      return (lista.find((c) => normalizarDescricao(c.nome) === nome) ?? lista[0])?.id ?? "";
    };
    return { serve, generica };
  }, [categorias]);

  function categoriaDe(l: LinhaImportada): { id: string; sugerida: boolean } {
    const doUsuario = escolhidas[l.chave];
    const compativel = (id: string | null | undefined) => {
      const c = categorias.find((x) => x.id === id);
      return !!c && categoriaServeTipo(c.nivel1, l.tipo);
    };
    if (doUsuario && compativel(doUsuario)) return { id: doUsuario, sugerida: false };
    const doHistorico = categoriaSugerida(sugestoes.porDescricao, l.descricao);
    if (doHistorico && compativel(doHistorico)) return { id: doHistorico, sugerida: true };
    return { id: categoriaPadrao.generica(l.tipo), sugerida: false };
  }

  const possivelDuplicata = (l: LinhaImportada) => !jaExistem.has(l.chave) && manuais.has(chaveManual(l));
  const marcadaNaPrevia = (l: LinhaImportada) =>
    !jaExistem.has(l.chave) && !desmarcadas.has(l.chave) && (!possivelDuplicata(l) || confirmadas.has(l.chave));
  const selecionadas = linhas.filter(marcadaNaPrevia);
  const resumo = resumirLinhas(selecionadas);
  const semCategoria = selecionadas.some((l) => !categoriaDe(l).id);

  function recomecar() {
    setNomeArquivo(null);
    setLidas([]);
    setAvisos([]);
    setJaExistem(new Set());
    setManuais(new Set());
    setConfirmadas(new Set());
    setInverter(false);
    setDesmarcadas(new Set());
    setEscolhidas({});
    setErro(null);
    setResultado(null);
    setDesfeitas(null);
    if (entrada.current) entrada.current.value = "";
  }

  function aoEscolherArquivo(arquivo: File | undefined) {
    if (!arquivo) return;
    recomecar();
    setNomeArquivo(arquivo.name);
    if (arquivo.size > TAMANHO_MAXIMO) {
      setErro("O arquivo é grande demais (máximo 5 MB). Baixe o extrato por períodos menores.");
      return;
    }
    startTransition(async () => {
      const leitura = lerExtrato(decodificarExtrato(await arquivo.arrayBuffer()));
      setLidas(leitura.linhas);
      setAvisos(leitura.avisos);
      if (leitura.linhas.length === 0) return;
      const datas = leitura.linhas.map((l) => l.data).sort();
      const r = await chamarAction(() => chavesJaImportadas(datas[0], datas[datas.length - 1]));
      if (r.error) setErro(r.error);
      else if ("chaves" in r) {
        setJaExistem(new Set(r.chaves));
        setManuais(new Set(r.manuais.map(chaveManual)));
      }
    });
  }

  function importar() {
    setErro(null);
    startTransition(async () => {
      const r = await chamarAction(() =>
        importarLancamentos({
          linhas: selecionadas.map((l) => ({ ...l, categoriaId: categoriaDe(l).id })),
          formaPagamentoId: formaId,
          respType: resp,
        }),
      );
      if (r.error) setErro(r.error);
      // Sem rede a prévia fica na tela; importar de novo é seguro (o que já entrou é reconhecido pela chave).
      if ("importId" in r && (!r.error || r.importId)) {
        setExtratoDoImportado(extratoDoMes(resumo.de ?? ""));
        setResultado(r);
        setLidas([]);
      }
    });
  }

  function desfazer() {
    if (!resultado?.importId) return;
    startTransition(async () => {
      const r = await chamarAction(() => desfazerImportacao(resultado.importId!));
      if (r.error) setErro(r.error);
      else setDesfeitas("removidos" in r ? (r.removidos ?? 0) : 0);
    });
  }

  // ── resultado ──
  if (resultado) {
    return (
      <div className="card">
        <div className="card-title">
          <Check size={18} aria-hidden /> {desfeitas !== null ? "Importação desfeita" : "Importação concluída"}
        </div>
        {desfeitas !== null ? (
          <p className="list-meta">{desfeitas === 1 ? "1 lançamento foi removido" : `${desfeitas} lançamentos foram removidos`}.</p>
        ) : (
          <>
            <p className="list-meta">
              {resultado.inseridos === 1 ? "1 lançamento importado" : `${resultado.inseridos ?? 0} lançamentos importados`}
              {resultado.ignorados ? `; ${resultado.ignorados} já existiam e foram pulados` : ""}.
            </p>
            {erro && (
              <p className="login-error" role="alert">
                {erro}
              </p>
            )}
            <div className="row-actions">
              <Link href={extratoDoImportado} className="row-action-btn pago">
                Ver no Extrato
              </Link>
              {resultado.importId && (
                <ConfirmButton
                  message={`Apagar ${resultado.inseridos === 1 ? "o lançamento" : `os ${resultado.inseridos} lançamentos`} desta importação?`}
                  onConfirm={desfazer}
                  className="row-action-btn excluir"
                  disabled={pending}
                >
                  Desfazer importação
                </ConfirmButton>
              )}
            </div>
          </>
        )}
        <button type="button" className="btn-submit" style={{ marginTop: 14 }} onClick={recomecar}>
          Importar outro arquivo
        </button>
      </div>
    );
  }

  if (!disponivel) {
    return (
      <div className="card">
        <p style={{ fontWeight: 700 }}>A importação de extrato ainda não está disponível.</p>
        <p style={{ marginTop: 6, fontSize: 14, color: "var(--ink-3)" }}>
          Falta aplicar a migration 0015 no banco (veja o README).
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="card">
        <div className="card-title">
          <FileUp size={18} aria-hidden /> Importar extrato do banco
        </div>
        <p className="list-meta">
          Baixe o extrato no app ou no site do banco, em <strong>OFX</strong> (recomendado) ou <strong>CSV</strong>, e escolha o arquivo.
          Ele é lido aqui no seu aparelho; você confere tudo antes de gravar. Se vocês dois têm acesso à mesma conta,
          importem o extrato dela só uma vez.
        </p>
        <label className="importar-arquivo">
          <input
            ref={entrada}
            type="file"
            accept=".ofx,.qfx,.csv,.txt"
            onChange={(e) => aoEscolherArquivo(e.target.files?.[0])}
            disabled={pending}
          />
          <span>{pending && !lidas.length ? "Lendo o arquivo…" : nomeArquivo ?? "Escolher arquivo (.ofx ou .csv)"}</span>
        </label>
        {erro && (
          <p className="login-error" role="alert">
            {erro}
          </p>
        )}
        {avisos.map((a) => (
          <p key={a} className="list-meta" style={{ marginTop: 8 }}>
            <CircleAlert size={14} aria-hidden style={{ verticalAlign: -2 }} /> {a}
          </p>
        ))}
      </div>

      {lidas.length > 0 && (
        <>
          <div className="card">
            <div className="card-title">Conferir antes de importar</div>
            <p className="list-meta">
              {resumo.de && resumo.ate ? `${fmtDataBR(resumo.de)} a ${fmtDataBR(resumo.ate)} · ` : ""}
              {resumo.despesas} {resumo.despesas === 1 ? "despesa" : "despesas"} ({fmtBRL(resumo.totalDespesas)}) · {resumo.receitas}{" "}
              {resumo.receitas === 1 ? "receita" : "receitas"} ({fmtBRL(resumo.totalReceitas)})
              {jaExistem.size > 0 && linhas.some((l) => jaExistem.has(l.chave)) && (
                <> · {linhas.filter((l) => jaExistem.has(l.chave)).length} já importadas (puladas)</>
              )}
            </p>
            <label className="importar-inverter">
              <input type="checkbox" checked={inverter} onChange={(e) => setInverter(e.target.checked)} />
              <span>
                Inverter receitas e despesas
                <small>Para fatura de cartão, em que os gastos vêm positivos.</small>
              </span>
            </label>

            <div className="form-group" style={{ marginTop: 14 }}>
              <span className="form-label">Forma de pagamento</span>
              <Chips
                rotulo="Forma de pagamento"
                opcoes={formasPagamento.map((f) => ({ id: f.id, nome: f.nome }))}
                valor={formaId}
                onChange={setFormaId}
              />
            </div>
            <div className="form-group">
              <span className="form-label">De quem são estes lançamentos?</span>
              <Chips
                rotulo="De quem são"
                opcoes={[
                  { id: "eu", nome: "Só meus" },
                  { id: "casal", nome: "Do casal" },
                ]}
                valor={resp}
                onChange={(id) => setResp(id as Responsavel)}
              />
            </div>
          </div>

          <ul className="importar-lista">
            {linhas.map((l) => {
              const existe = jaExistem.has(l.chave);
              const { id, sugerida } = categoriaDe(l);
              return (
                <LinhaDaPrevia
                  key={l.chave}
                  linha={l}
                  existe={existe}
                  marcada={marcadaNaPrevia(l)}
                  possivelDuplicata={possivelDuplicata(l)}
                  categoriaId={id}
                  sugerida={sugerida}
                  opcoes={categoriaPadrao.serve(l.tipo)}
                  onMarcar={(marcada) => {
                    const alterar = (atual: Set<string>, incluir: boolean) => {
                      const novo = new Set(atual);
                      if (incluir) novo.add(l.chave);
                      else novo.delete(l.chave);
                      return novo;
                    };
                    setDesmarcadas((atual) => alterar(atual, !marcada));
                    setConfirmadas((atual) => alterar(atual, marcada));
                  }}
                  onCategoria={(categoria) => setEscolhidas((atual) => ({ ...atual, [l.chave]: categoria }))}
                />
              );
            })}
          </ul>

          <div className="form-actions">
            {erro && (
              <p className="login-error" role="alert">
                {erro}
              </p>
            )}
            <button
              type="button"
              className="btn-submit"
              onClick={importar}
              disabled={pending || selecionadas.length === 0 || !formaId || semCategoria}
            >
              {pending
                ? "Importando…"
                : selecionadas.length === 0
                  ? "Nenhum lançamento selecionado"
                  : !formaId
                    ? "Escolha a forma de pagamento"
                    : `Importar ${selecionadas.length} ${selecionadas.length === 1 ? "lançamento" : "lançamentos"}`}
            </button>
          </div>
        </>
      )}
    </>
  );
}
