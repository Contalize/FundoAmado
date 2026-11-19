"use client"; // Error boundaries são Client Components

import { AlertTriangle } from "lucide-react";

// Cobre as páginas logadas: uma falha de leitura (unwrap, em src/lib/consulta.ts) cai aqui,
// nunca vira "R$ 0,00"/"nenhum item" silencioso. O texto do erro só aparece em desenvolvimento.
export default function ErroApp({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <div className="empty">
      <AlertTriangle size={40} className="empty-icon" aria-hidden />
      <p>Não foi possível carregar esta página agora. Seus dados continuam salvos.</p>
      {process.env.NODE_ENV === "development" && (
        <p style={{ fontSize: 12, color: "var(--red)", overflowWrap: "anywhere" }}>{error.message}</p>
      )}
      <button type="button" className="btn-submit" onClick={retry} style={{ marginTop: 12 }}>
        Tentar novamente
      </button>
    </div>
  );
}
