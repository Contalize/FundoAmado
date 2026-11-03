import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700", "800", "900"],
});

export const metadata: Metadata = {
  title: { default: "FundoAmado", template: "%s · FundoAmado" },
  description: "Finanças da família e projetos de vida: casamento, reforma, imóvel, viagem.",
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  // iPhone: ao adicionar à tela de início, abre em tela cheia com o nome certo.
  appleWebApp: { capable: true, title: "FundoAmado", statusBarStyle: "default" },
};

// viewportFit "cover" deixa a página ocupar a tela toda no iPhone (a barra de baixo e o
// cabeçalho compensam o entalhe e a barra de início com env(safe-area-inset-*) no CSS).
// Zoom continua liberado (acessibilidade).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={inter.className}>
      <body>{children}</body>
    </html>
  );
}
