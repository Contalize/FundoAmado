"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Flashlight, Keyboard, X } from "lucide-react";
import { buscarProduto } from "@/app/(app)/compras/produto-actions";
import { SEM_CONEXAO } from "@/lib/chamar-action";
import { normalizarEan, type PrecoPago, type Produto } from "@/lib/produtos";

type Formato = "ean_13" | "ean_8" | "upc_a" | "upc_e";
const FORMATOS: Formato[] = ["ean_13", "ean_8", "upc_a", "upc_e"];

interface DetectorDeCodigo {
  detect(fonte: HTMLVideoElement | ImageData): Promise<{ rawValue: string }[]>;
}
type DetectorCtor = new (opcoes: { formats: Formato[] }) => DetectorDeCodigo;

// BarcodeDetector nativo (Chrome/Android) só se de fato funciona: o Chrome expõe o construtor mesmo sem o módulo do Google
// Play Services (detect lança NotSupportedError). Um detect de teste decide; senão, ponyfill ZXing Wasm sob demanda.
// O .wasm vem do próprio site (public/zxing/): o padrão da biblioteca é baixá-lo de um CDN (jsDelivr), o que entregaria
// o IP da pessoa a um terceiro e seria barrado pela CSP (connect-src 'self'). Ao atualizar o zxing-wasm, a cópia em
// public/ tem de acompanhar (src/lib/zxing-wasm.test.ts confere).
async function obterDetector(): Promise<DetectorCtor | null> {
  const nativo = (globalThis as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (nativo) {
    try {
      await new nativo({ formats: FORMATOS }).detect(new ImageData(1, 1));
      return nativo;
    } catch {
      // cai no ponyfill
    }
  }
  try {
    const mod = await import("barcode-detector/ponyfill");
    mod.setZXingModuleOverrides({
      locateFile: (caminho: string, prefixo: string) => (caminho.endsWith(".wasm") ? "/zxing/zxing_reader.wasm" : prefixo + caminho),
    });
    const Ctor = mod.BarcodeDetector as unknown as DetectorCtor;
    await new Ctor({ formats: FORMATOS }).detect(new ImageData(1, 1)); // força o wasm a carregar agora
    return Ctor;
  } catch {
    return null;
  }
}

const BLOQUEADA = "A câmera está bloqueada. Libere nas permissões do navegador (cadeado ao lado do endereço) e abra de novo.";
const MSG_ERRO_CAMERA: Record<string, string> = {
  NotAllowedError: BLOQUEADA,
  SecurityError: BLOQUEADA,
  NotFoundError: "Este aparelho não tem câmera.",
  NotReadableError: "A câmera está em uso por outro app. Feche-o e tente de novo.",
};

interface Props {
  aberto: boolean;
  onFechar: () => void;
  // Chamado com o produto achado no que a familia ja tem; sem produto, so o EAN, para dar o nome na 1a vez. Junto vem
  // o historico de precos pagos por esse codigo.
  onProduto: (resultado: { ean: string; produto: Produto | null; historico: PrecoPago[] }) => void;
}

export function BarcodeScannerModal({ aberto, onFechar, onProduto }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trilha = useRef<MediaStreamTrack | null>(null);
  const [manual, setManual] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [lanterna, setLanterna] = useState<boolean | null>(null); // null = aparelho sem lanterna
  const [buscando, startBusca] = useTransition();
  const ocupado = useRef(false);
  const janela = useRef<HTMLDialogElement>(null);
  // Sobe a cada fechamento: a busca que ainda estava no ar quando a pessoa fechou não preenche nada.
  const sessao = useRef(0);

  const aoLer = useRef<(codigo: string) => void>(() => {});
  useEffect(() => {
    aoLer.current = (codigo: string) => {
      const ean = normalizarEan(codigo);
      if (!ean || ocupado.current) return;
      ocupado.current = true;
      setErro(null);
      const minha = sessao.current;
      startBusca(async () => {
        try {
          const r = await buscarProduto(ean);
          if (minha !== sessao.current) return;
          if ("erro" in r) {
            setErro(r.erro);
            setTimeout(() => (ocupado.current = false), 2500); // não relê o mesmo código 4x por segundo
            return;
          }
          onProduto({ ean, produto: r.encontrado ? r.produto : null, historico: r.historico });
          ocupado.current = false;
        } catch (err) {
          unstable_rethrow(err);
          setErro(SEM_CONEXAO);
          setTimeout(() => (ocupado.current = false), 2500);
        }
      });
    };
  });

  useEffect(() => {
    if (!aberto) return;
    // showModal: fica acima de outra gaveta aberta (a ficha do item), que uma div fixa não alcança.
    if (!janela.current?.open) janela.current?.showModal();
    return () => {
      sessao.current += 1;
      ocupado.current = false;
    };
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    queueMicrotask(() => {
      setManual("");
      setErro(null);
    });
    if (!navigator.mediaDevices?.getUserMedia) {
      queueMicrotask(() => setFalha("Câmera indisponível aqui (o navegador só libera a câmera em página segura, https). Digite o código abaixo."));
      return;
    }
    let ativo = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    void (async () => {
      // Câmera primeiro: o aviso de permissão aparece na hora e o vídeo já mostra a imagem enquanto o leitor carrega.
      // 640x480 (o padrão) deixa um EAN pequeno demais para ler; pede-se 1280x720.
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (e) {
        if (ativo) setFalha(`${MSG_ERRO_CAMERA[(e as DOMException).name] ?? "Não consegui abrir a câmera."} Digite o código abaixo.`);
        return;
      }
      if (!ativo) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }

      // Foco contínuo e lanterna só se o aparelho declarar suporte (applyConstraints rejeita o que não existe).
      const t = stream.getVideoTracks()[0];
      trilha.current = t;
      const cap = (t.getCapabilities?.() ?? {}) as { focusMode?: string[]; torch?: boolean };
      if (cap.focusMode?.includes("continuous")) {
        await t.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
      }
      if (ativo && cap.torch) setLanterna(false);

      const Detector = await obterDetector();
      if (!ativo) return;
      if (!Detector) {
        stream.getTracks().forEach((t) => t.stop());
        setFalha("O leitor de código de barras não carregou. Digite o código abaixo.");
        return;
      }
      const detector = new Detector({ formats: FORMATOS });

      const laco = async () => {
        if (ativo && video && video.readyState >= 2 && !ocupado.current) {
          try {
            const [achado] = await detector.detect(video);
            if (achado) aoLer.current(achado.rawValue);
          } catch {
            // detect só lança se o serviço falhou ("sem código no quadro" devolve []): avisa em vez de ficar mudo
            stream?.getTracks().forEach((t) => t.stop());
            if (ativo) setFalha("O leitor falhou neste aparelho. Digite o código abaixo.");
            return;
          }
        }
        if (ativo) timer = setTimeout(laco, 250);
      };
      void laco();
    })();

    return () => {
      ativo = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      trilha.current = null;
      setFalha(null);
      setLanterna(null);
    };
  }, [aberto]);

  function alternarLanterna() {
    const ligar = !lanterna;
    void trilha.current
      ?.applyConstraints({ advanced: [{ torch: ligar } as MediaTrackConstraintSet] })
      .then(() => setLanterna(ligar))
      .catch(() => setLanterna(null)); // falhou: esconde o botão
  }

  if (!aberto) return null;

  return (
    <dialog
      ref={janela}
      aria-label="Ler código de barras"
      // Esc e o "voltar" do Android: quem fecha é o estado, para a câmera desligar junto.
      onCancel={(e) => {
        e.preventDefault();
        onFechar();
      }}
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        maxWidth: "none",
        maxHeight: "none",
        margin: 0,
        padding: 0,
        border: "none",
        background: "rgba(0,0,0,.85)",
        display: "flex",
        flexDirection: "column",
        paddingBottom: "calc(16px + env(safe-area-inset-bottom))",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 16, color: "#fff" }}>
        <strong>Bipar produto</strong>
        <button
          type="button"
          onClick={onFechar}
          aria-label="Fechar"
          style={{
            color: "#fff",
            minWidth: 44,
            minHeight: 44,
            background: "rgba(0,0,0,.45)",
            border: "none",
            borderRadius: 22,
          }}
        >
          <X />
        </button>
      </div>

      {!falha && (
        <div style={{ position: "relative", overflow: "hidden" }}>
          <video ref={videoRef} playsInline muted autoPlay style={{ width: "100%", maxHeight: "50dvh", objectFit: "cover", display: "block" }} />
          {/* moldura de mira: guia para centralizar o código e chegar perto */}
          <div
            aria-hidden
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              width: "80%",
              height: "35%",
              transform: "translate(-50%,-50%)",
              border: "2px solid #fff",
              borderRadius: 12,
              boxShadow: "0 0 0 100vmax rgba(0,0,0,.35)",
              pointerEvents: "none",
            }}
          />
          {lanterna !== null && (
            <button
              type="button"
              onClick={alternarLanterna}
              aria-label={lanterna ? "Apagar lanterna" : "Acender lanterna"}
              aria-pressed={lanterna}
              style={{
                position: "absolute",
                right: 12,
                top: 12,
                minWidth: 44,
                minHeight: 44,
                borderRadius: 22,
                color: "#fff",
                background: lanterna ? "#f59e0b" : "rgba(0,0,0,.55)",
              }}
            >
              <Flashlight size={20} aria-hidden />
            </button>
          )}
          <p style={{ position: "absolute", left: 0, right: 0, bottom: 8, textAlign: "center", color: "#fff", fontSize: 13 }}>
            Centralize o código na moldura, a uns 15 cm
          </p>
        </div>
      )}
      {falha && (
        <p role="alert" style={{ color: "#fff", padding: "0 16px" }}>
          {falha}
        </p>
      )}

      <form
        style={{ display: "flex", gap: 8, padding: 16, marginTop: "auto" }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!normalizarEan(manual)) return setErro("O código tem de 8 a 14 dígitos.");
          aoLer.current(manual);
        }}
      >
        <input
          className="form-control"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Ou digite o código de barras"
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          aria-label="Código de barras"
          style={{ flex: 1, minWidth: 0, minHeight: 48, padding: "0 12px", borderRadius: 8 }}
        />
        <button
          type="submit"
          className="btn-submit"
          disabled={buscando}
          style={{ width: "auto", marginTop: 0, minHeight: 48, display: "inline-flex", alignItems: "center", gap: 6 }}
        >
          <Keyboard size={18} aria-hidden /> {buscando ? "Buscando…" : "Buscar"}
        </button>
      </form>
      {erro && (
        <p role="alert" style={{ color: "#fecaca", padding: "0 16px 16px" }}>
          {erro}
        </p>
      )}
    </dialog>
  );
}
