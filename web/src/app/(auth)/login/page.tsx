import type { Metadata } from "next";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ erro?: string; confirmado?: string; "senha-trocada"?: string }>;
}) {
  const params = await searchParams;
  // Só chaves conhecidas viram aviso, com texto fixo: nada da URL aparece na tela.
  const aviso = params.confirmado === "1" ? "confirmado" : params["senha-trocada"] === "1" ? "senha-trocada" : null;
  return <LoginForm linkInvalido={params.erro === "link-invalido"} aviso={aviso} />;
}
