import type { Metadata } from "next";

// A página é componente de cliente (useActionState) e não exporta metadata: o título da aba vem daqui.
export const metadata: Metadata = { title: "Criar conta" };

export default function CadastroLayout({ children }: { children: React.ReactNode }) {
  return children;
}
