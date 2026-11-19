"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { Check, Copy, FileText, MoreHorizontal, Paperclip, Pencil, Trash2, X } from "lucide-react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { excluirLancamento, marcarComoPago } from "@/app/(app)/lancamentos/actions";
import {
  registrarComprovante,
  removerComprovante,
  urlDoComprovante,
} from "@/app/(app)/lancamentos/comprovante-actions";
import { chamarAction } from "@/lib/chamar-action";
import { avisarExclusao } from "@/lib/exclusao-cliente";
import { avisarPagamento } from "@/lib/pagamento-cliente";
import { descartarEnvio, enviarComprovante } from "@/lib/comprovante-cliente";

interface Props {
  id: string;
  statusPagamento: string;
  // Receita: o botão diz "recebido" em vez de "pago".
  receita?: boolean;
  householdId: string;
  temAnexo: boolean;
  // Já formatados: a confirmação de excluir diz exatamente o que vai embora.
  descricao: string;
  valor: string;
  data: string;
}

// Na linha ficam as ações do dia a dia (editar, marcar pago); o resto vai no menu "Mais", com texto.
export function LancamentoActions({ id, statusPagamento, receita, householdId, temAnexo, descricao, valor, data }: Props) {
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [linkPronto, setLinkPronto] = useState<string | null>(null);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);

  const fecharMenu = () => {
    if (menuRef.current) menuRef.current.open = false;
  };

  function handleMarcarPago() {
    setErro(null);
    startTransition(async () => {
      const resultado = await chamarAction(() => marcarComoPago(id));
      if (resultado.error) setErro(resultado.error);
      else if ("anteriores" in resultado && resultado.anteriores) {
        avisarPagamento(resultado.anteriores, receita ? "Marcada como recebida." : "Marcado como pago.");
      }
    });
  }

  function escolherArquivo() {
    fecharMenu();
    setErro(null);
    arquivoRef.current?.click();
  }

  function aoEscolher(arquivo: File | undefined) {
    if (!arquivo) return;
    startTransition(async () => {
      const envio = await enviarComprovante(arquivo, householdId, id);
      if ("erro" in envio) {
        setErro(envio.erro);
        return;
      }
      const resultado = await chamarAction(() => registrarComprovante(id, envio.caminho));
      if (resultado.error) {
        await descartarEnvio(envio.caminho);
        setErro(resultado.error);
      }
    });
  }

  function ver() {
    fecharMenu();
    setErro(null);
    // O navegador só deixa abrir janela em resposta direta ao toque: abre em branco já e preenche depois.
    const janela = window.open("about:blank", "_blank");
    startTransition(async () => {
      const res = await chamarAction(() => urlDoComprovante(id));
      const url = "url" in res ? res.url : null;
      if (!url) {
        janela?.close();
        setErro(res.error ?? "Não foi possível abrir o comprovante.");
      } else if (janela) {
        janela.opener = null; // a página aberta não precisa enxergar o app
        janela.location.href = url;
      } else {
        setLinkPronto(url); // pop-up bloqueado: oferece o link para tocar
      }
    });
  }

  function remover() {
    startTransition(async () => {
      const resultado = await chamarAction(() => removerComprovante(id));
      setErro(resultado.error);
    });
  }

  return (
    <div className="row-actions">
      <Link href={`/lancamentos/${id}/editar`} className="row-action-btn" aria-label="Editar" title="Editar">
        <Pencil size={16} aria-hidden />
      </Link>
      {statusPagamento === "A Pagar" && (
        <button
          type="button"
          className="row-action-btn pago"
          onClick={handleMarcarPago}
          disabled={isPending}
          aria-label={receita ? "Marcar recebido" : "Marcar pago"}
          title={receita ? "Marcar recebido" : "Marcar pago"}
        >
          <Check size={16} aria-hidden /> <span className="rotulo">{receita ? "Marcar recebido" : "Marcar pago"}</span>
        </button>
      )}

      <details className="menu-mais" ref={menuRef}>
        <summary className="row-action-btn" aria-label="Mais ações" title="Mais ações">
          <MoreHorizontal size={16} aria-hidden />
        </summary>
        <div className="menu-mais-painel">
          <Link href={`/lancamentos/novo?copiar=${id}`} className="menu-item">
            <Copy size={16} aria-hidden /> Repetir lançamento
          </Link>
          {temAnexo ? (
            <>
              <button type="button" className="menu-item" onClick={ver} disabled={isPending}>
                <FileText size={16} aria-hidden /> Ver comprovante
              </button>
              <button type="button" className="menu-item" onClick={escolherArquivo} disabled={isPending}>
                <Paperclip size={16} aria-hidden /> Trocar comprovante
              </button>
              <ConfirmButton
                message="Remover o comprovante deste lançamento?"
                onConfirm={remover}
                className="menu-item"
                disabled={isPending}
              >
                <X size={16} aria-hidden /> Remover comprovante
              </ConfirmButton>
            </>
          ) : (
            <button type="button" className="menu-item" onClick={escolherArquivo} disabled={isPending}>
              <Paperclip size={16} aria-hidden /> Anexar comprovante
            </button>
          )}
          <ConfirmButton
            message={`Excluir "${descricao}", ${valor}, de ${data}?`}
            onConfirm={() =>
              startTransition(async () => {
                const resultado = await chamarAction(() => excluirLancamento(id));
                setErro(resultado.error);
                if (!resultado.error && "auditoriaId" in resultado && resultado.auditoriaId) {
                  avisarExclusao(resultado.auditoriaId, temAnexo);
                }
              })
            }
            className="menu-item excluir"
            disabled={isPending}
          >
            <Trash2 size={16} aria-hidden /> Excluir lançamento
          </ConfirmButton>
        </div>
      </details>

      {/* Foto ou PDF: no celular o sistema oferece câmera, galeria ou arquivos. */}
      <input
        ref={arquivoRef}
        type="file"
        accept="image/*,application/pdf"
        hidden
        onChange={(ev) => {
          aoEscolher(ev.target.files?.[0]);
          ev.target.value = ""; // permite escolher o mesmo arquivo de novo
        }}
      />

      {isPending && (
        <p className="list-meta" role="status">
          Aguarde…
        </p>
      )}
      {erro && (
        <p className="login-error linha-erro" role="alert">
          {erro}
        </p>
      )}
      {linkPronto && (
        <a className="row-action-btn pago" href={linkPronto} target="_blank" rel="noopener noreferrer">
          Abrir comprovante
        </a>
      )}
    </div>
  );
}
