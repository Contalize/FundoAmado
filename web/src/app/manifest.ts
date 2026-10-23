import type { MetadataRoute } from "next";

// Instalável no celular ("Adicionar à tela de início"): abre em tela cheia direto no Início.
// Sem service worker de propósito: os dados são financeiros e sempre devem vir do servidor.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FundoAmado",
    short_name: "FundoAmado",
    description: "Finanças da família e projetos de vida: casamento, reforma, imóvel, viagem.",
    lang: "pt-BR",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#221E1F",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      // O desenho já fica na zona segura central: o mesmo arquivo serve ao ícone mascarado do Android.
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
