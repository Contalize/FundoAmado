"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Keyboard, X } from "lucide-react";
import { buscarProduto } from "@/app/(app)/compras/produto-actions";
import { normalizarEan, type PrecoPago, type Produto } from "@/lib/produtos";

interface DetectorDeCodigo {
  detect(fonte: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
type DetectorCtor = new (opcoes: { formats: ("ean_13" | "ean_8" | "upc_a" | "upc_e")[] }) => DetectorDeCodigo;

// BarcodeDetector nativo (Chrome/Android) primeiro; em iOS/Safari carrega o ponyfill ZXing Wasm sob demanda.
// O .wasm vem do próprio site (public/zxing/): o padrão da biblioteca é baixá-lo de um CDN (jsDelivr), o que entregaria
// o IP da pessoa a um terceiro e seria barrado pela CSP (connect-src 'self'). Ao atualizar o zxing-wasm, a cópia em
// public/ tem de acompanhar (src/lib/zxing-wasm.test.ts confere).
async function obterDetector(): Promise<DetectorCtor | null> {
  const nativo = (globalThis as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (nativo) return nativo;
  try {
    const mod = await import("barcode-detector/ponyfill");
    mod.setZXingModuleOverrides({
      locateFile: (caminho: string, prefixo: string) => (caminho.endsWith(".wasm") ? "/zxing/zxing_reader.wasm" : prefixo + caminho),
    });
    return mod.BarcodeDetector as unknown as DetectorCtor;
  } catch {
    return null;
  }
}

interface Props {
  aberto: boolean;
  onFechar: () => void;
  // Chamado com o produto achado no que a familia ja tem; sem produto, so o EAN, para dar o nome na 1a vez. Junto vem
  // o historico de precos pagos por esse codigo.
  onProduto: (resultado: { ean: string; produto: Produto | null; historico: PrecoPago[] }) => void;
}

export function BarcodeScannerModal({ aberto, onFechar, onProduto }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [manual, setManual] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [semCamera, setSemCamera] = useState(false);
  const [buscando, startBusca] = useTransition();
  const ocupado = useRef(false);

  const aoLer = useRef<(codigo: string) => void>(() => {});
  useEffect(() => {
    aoLer.current = (codigo: string) => {
      const ean = normalizarEan(codigo);
      if (!ean || ocupado.current) return;
      ocupado.current = true;
      setErro(null);
      startBusca(async () => {
        const r = await buscarProduto(ean);
        if ("erro" in r) setErro(r.erro);
        else onProduto({ ean, produto: r.encontrado ? r.produto : null, historico: r.historico });
        ocupado.current = false;
      });
    };
  });

  useEffect(() => {
    if (!aberto) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      queueMicrotask(() => setSemCamera(true));
      return;
    }
    let ativo = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    void (async () => {
      const Detector = await obterDetector();
      if (!ativo) return;
      if (!Detector) {
        setSemCamera(true);
        return;
      }
      const detector = new Detector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] });

      const laco = async () => {
        const video = videoRef.current;
        if (ativo && video && video.readyState >= 2 && !ocupado.current) {
          try {
            const [achado] = await detector.detect(video);
            if (achado) aoLer.current(achado.rawValue);
          } catch {
            // frame sem codigo legivel: segue
          }
        }
        if (ativo) timer = setTimeout(laco, 250);
      };

      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        if (!ativo) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (videoRef.current) videoRef.current.srcObject = s;
        void videoRef.current?.play();
        void laco();
      } catch {
        if (ativo) setSemCamera(true);
      }
    })();

    return () => {
      ativo = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [aberto]);

  if (!aberto) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ler código de barras"
      style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(0,0,0,.85)", display: "flex", flexDirection: "column" }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 16, color: "#fff" }}>
        <strong>Bipar produto</strong>
        <button type="button" onClick={onFechar} aria-label="Fechar" style={{ color: "#fff", minWidth: 44, minHeight: 44 }}>
          <X />
        </button>
      </div>

      {!semCamera && (
        <video ref={videoRef} playsInline muted style={{ width: "100%", maxHeight: "50dvh", objectFit: "cover" }} />
      )}
      {semCamera && (
        <p style={{ color: "#fff", padding: "0 16px" }}>
          Câmera indisponível neste aparelho ou sem permissão. Digite o código abaixo.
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
          inputMode="numeric"
          autoComplete="off"
          placeholder="Ou digite o código de barras"
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          aria-label="Código de barras"
          style={{ flex: 1, minHeight: 48, padding: "0 12px", borderRadius: 8 }}
        />
        <button type="submit" className="btn-submit" disabled={buscando} style={{ minHeight: 48 }}>
          <Keyboard size={18} aria-hidden /> {buscando ? "Buscando…" : "Buscar"}
        </button>
      </form>
      {erro && (
        <p role="alert" style={{ color: "#fecaca", padding: "0 16px 16px" }}>
          {erro}
        </p>
      )}
    </div>
  );
}
