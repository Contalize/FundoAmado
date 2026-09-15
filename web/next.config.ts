import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Evita que o Next confunda esta pasta com o package-lock.json da raiz do
  // repositório (que guarda os arquivos .gs/.html do app antigo, fora deste
  // git repo).
  turbopack: {
    root: path.join(__dirname),
  },
};

export default nextConfig;
