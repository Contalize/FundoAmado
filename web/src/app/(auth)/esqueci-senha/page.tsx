import type { Metadata } from "next";
import { EsqueciSenhaForm } from "./EsqueciSenhaForm";

export const metadata: Metadata = { title: "Esqueci minha senha" };

export default async function EsqueciSenhaPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string }>;
}) {
  const { erro } = await searchParams;
  return <EsqueciSenhaForm linkInvalido={erro === "link-invalido"} />;
}
