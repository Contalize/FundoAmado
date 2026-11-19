"use client";

import Link from "next/link";
import { useId, useRef, useState, useTransition, type ToggleEvent } from "react";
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

interface Props {
  id: string;
  statusPagamento: string;
  // Receita: o botão diz "recebido" em vez de "pago".
  receita?: boolean;
  // Compra no cartão: paga-se a fatura (em Cartões), não cada compra.
  naFatura?: boolean;
  householdId: string;
  temAnexo: boolean;
  // Já formatados: a confirmação de excluir diz exatamente o que vai embora.
  descricao: string;
  valor: string;
  data: string;
}

// Na linha ficam as ações do dia a dia (editar, marcar pago); o resto vai no menu "Mais", com texto.
export function LancamentoActions({ id, statusPagamento, receita, naFatura, householdId, temAnexo, descricao, valor, data }: Props) {
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);
  const [linkPronto, setLinkPronto] = useState<string | null>(null);
  const menuId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const botaoMenuRef = useRef<HTMLButtonElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);

  const fecharMenu = () => menuRef.current?.hidePopover();

  // O menu é um popover (camada de cima: não fica atrás da barra inferior, fecha ao tocar fora e com Esc, e abrir
  // outro fecha este). Abre embaixo do botão; sem espaço até a barra inferior, abre para cima.
  function posicionarMenu(ev: ToggleEvent<HTMLDivElement>) {
    if (ev.newState !== "open" || !botaoMenuRef.current) return;
    const botao = botaoMenuRef.current.getBoundingClientRect();
    const barra = document.querySelector(".tab-bar")?.getBoundingClientRect();
    const limite = barra && barra.top > window.innerHeight / 2 ? barra.top : window.innerHeight;
    const painel = ev.currentTarget.style;
    const abreParaCima = limite - botao.bottom < 240 && botao.top > limite - botao.bottom;
    painel.top = abreParaCima ? "auto" : `${botao.bottom + 6}px`;
    painel.bottom = abreParaCima ? `${window.innerHeight - botao.top + 6}px` : "auto";
    painel.left = `${Math.max(8, Math.min(botao.right - 230, window.innerWidth - 238))}px`;
  }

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
      // O envio usa o supabase-js inteiro (Storage): só baixa quando alguém anexa, não com o Extrato.
      const { descartarEnvio, enviarComprovante } = await import("@/lib/comprovante-cliente");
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
      <Link href={`/lancamentos/${id}/editar`} className="row-action-btn" aria-label={`Editar ${descricao}`} title="Editar">
        <Pencil size={16} aria-hidden />
      </Link>
      {statusPagamento === "A Pagar" && !naFatura && (
        <button
          type="button"
          className="row-action-btn pago"
          onClick={handleMarcarPago}
          disabled={isPending}
          aria-label={receita ? `Marcar ${descricao} como recebido` : `Marcar ${descricao} como pago`}
          title={receita ? "Marcar recebido" : "Marcar pago"}
        >
          <Check size={16} aria-hidden /> <span className="rotulo">{receita ? "Marcar recebido" : "Marcar pago"}</span>
        </button>
      )}

      <button
        ref={botaoMenuRef}
        type="button"
        className="row-action-btn"
        popoverTarget={menuId}
        aria-label={`Mais ações de ${descricao}`}
        title="Mais ações"
      >
        <MoreHorizontal size={16} aria-hidden />
      </button>
      <div id={menuId} ref={menuRef} popover="auto" className="menu-mais-painel" onBeforeToggle={posicionarMenu}>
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
