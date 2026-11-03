"use client"; // Error boundaries são Client Components

// Último recurso: só entra quando o próprio layout raiz falha. Substitui o documento inteiro, então não tem o
// CSS do app nem imagens: estilo inline. Falhas das páginas logadas ficam no (app)/error.tsx.
export default function ErroGlobal({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="pt-BR">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          fontFamily: "system-ui, sans-serif",
          color: "#22211F",
          background: "#ffffff",
          textAlign: "center",
        }}
      >
        <div style={{ width: "100%", maxWidth: 340 }}>
          <h1 style={{ fontSize: 20, margin: "0 0 8px" }}>Algo deu errado</h1>
          <p style={{ fontSize: 14, color: "#6b6560", margin: "0 0 20px" }}>
            Não foi possível abrir o FundoAmado agora. Tente novamente em instantes.
          </p>
          <button
            type="button"
            onClick={() => retry()}
            style={{
              width: "100%",
              minHeight: 52,
              border: 0,
              borderRadius: 12,
              background: "#8F5F5A",
              color: "#ffffff",
              fontSize: 16,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Tentar novamente
          </button>
        </div>
      </body>
    </html>
  );
}
