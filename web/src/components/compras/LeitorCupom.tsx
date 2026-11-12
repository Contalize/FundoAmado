"use client";

import { useState, useTransition } from "react";
import { Check, QrCode, X } from "lucide-react";
import { extrairDadosNFCe, type DadosNFCe } from "@/lib/cupom";
import { processarCupomAutomatico } from "@/app/(app)/compras/actions";
import { excluirLancamento } from "@/app/(app)/lancamentos/actions";
import { avisar } from "@/lib/avisos";
import { fmtBRL } from "@/lib/format";

interface Props {
  listaId: string;
}

export function LeitorCupom({ listaId }: Props) {
  const [aberto, setAberto] = useState(false);
  const [inputTexto, setInputTexto] = useState("");
  const [dados, setDados] = useState<DadosNFCe | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function processarTexto(texto: string) {
    setInputTexto(texto);
    if (!texto.trim()) {
      setDados(null);
      setErro(null);
      return;
    }

    const resultado = extrairDadosNFCe(texto);
    if (resultado.valido) {
      setDados(resultado);
      setErro(null);
    } else {
      setDados(null);
      setErro("Não reconhecemos este QR code, XML ou chave de NFC-e. Cole a URL completa, o XML ou a chave de 44 dígitos.");
    }
  }

  function finalizarComCupom() {
    if (!dados) return;
    const textoCru = inputTexto;

    startTransition(async () => {
      const res = await processarCupomAutomatico(textoCru, listaId);
      if (res.error) {
        setErro(res.error);
        return;
      }
      setAberto(false);
      setInputTexto("");
      setDados(null);
      const idCriado = res.lancamentoId;
      avisar(
        `NFC-e processada! ${res.valor ? `Gasto de ${fmtBRL(res.valor)} lançado e dividido.` : "Gasto lançado e itens baixados."}`,
        idCriado
          ? {
              rotulo: "Desfazer",
              aoTocar: () => {
                void excluirLancamento(idCriado);
              },
            }
          : undefined,
      );
    });
  }

  return (
    <div style={{ marginTop: 10 }}>
      {!aberto ? (
        <button
          type="button"
          onClick={() => setAberto(true)}
          className="row-action-btn"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            padding: "8px 12px",
            backgroundColor: "var(--color-bg-subtle, rgba(99, 102, 241, 0.08))",
            color: "var(--color-primary, #6366f1)",
            border: "1px dashed var(--color-primary, #6366f1)",
            borderRadius: 6,
            cursor: "pointer",
            width: "100%",
            justifyContent: "center",
          }}
        >
          <QrCode size={16} />
          Escanear Cupom Fiscal (NFC-e) para fechar tudo em 1 toque
        </button>
      ) : (
        <div
          className="card"
          style={{
            border: "1px solid var(--color-primary, #6366f1)",
            backgroundColor: "var(--color-bg, #ffffff)",
            padding: 14,
            borderRadius: 8,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 14 }}>
              <QrCode size={18} style={{ color: "var(--color-primary, #6366f1)" }} />
              Cupom Fiscal Automático (NFC-e)
            </div>
            <button
              type="button"
              onClick={() => {
                setAberto(false);
                setDados(null);
                setErro(null);
                setInputTexto("");
              }}
              style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-muted, #64748b)" }}
              aria-label="Fechar"
            >
              <X size={18} />
            </button>
          </div>

          <p style={{ fontSize: 12, color: "var(--color-text-secondary, #475569)", margin: "0 0 10px 0", lineHeight: 1.4 }}>
            Cole o link do QR code da SEFAZ, o XML da nota ou a chave de 44 dígitos. O sistema divide o gasto, atualiza os preços no catálogo e dá baixa nos itens da lista automaticamente:
          </p>

          <input
            type="text"
            className="form-control"
            value={inputTexto}
            onChange={(e) => processarTexto(e.target.value)}
            placeholder="Cole aqui a URL do QR Code, XML ou chave da NFC-e..."
            style={{ fontSize: 13, marginBottom: 8 }}
          />

          {erro && (
            <div style={{ fontSize: 12, color: "var(--color-danger, #ef4444)", marginBottom: 10 }}>
              {erro}
            </div>
          )}

          {dados && dados.valido && (
            <div
              style={{
                backgroundColor: "rgba(16, 185, 129, 0.08)",
                border: "1px solid rgba(16, 185, 129, 0.25)",
                padding: "10px 12px",
                borderRadius: 6,
                marginBottom: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--color-success, #10b981)", fontWeight: 700, fontSize: 13 }}>
                <Check size={16} />
                Cupom NFC-e reconhecido ({dados.estado || "Brasil"})
                {dados.itens && dados.itens.length > 0 && ` · ${dados.itens.length} item(ns)`}
              </div>

              {dados.valorTotal ? (
                <div style={{ marginTop: 4, fontSize: 18, fontWeight: 800, color: "var(--color-text, #0f172a)" }}>
                  Total: {fmtBRL(dados.valorTotal)}
                </div>
              ) : (
                <div style={{ marginTop: 4, fontSize: 12, color: "var(--color-text-muted, #64748b)" }}>
                  Chave: ...{dados.chaveAcesso?.slice(-12)}
                </div>
              )}
            </div>
          )}

          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              disabled={!dados || isPending}
              onClick={finalizarComCupom}
              className="row-action-btn pago"
              style={{ flex: 1, padding: "8px 12px", justifyContent: "center" }}
            >
              {isPending ? "Processando..." : "Processar tudo em 1 toque"}
            </button>
            <button
              type="button"
              onClick={() => setAberto(false)}
              className="row-action-btn"
              style={{ padding: "8px 12px" }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
