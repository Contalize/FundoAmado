import Link from "next/link";
import { Logo } from "@/components/Logo";

// Endereço que não existe ou id inválido/de outra família (notFound() nas páginas). Sem login o
// "Voltar ao início" cai no /login pelo proxy.
export default function NaoEncontrado() {
  return (
    <div className="login-screen">
      <div className="login-card">
        <Logo />
        <h1 className="login-title" style={{ marginTop: 20 }}>
          Página não encontrada
        </h1>
        <p className="login-subtitle">O endereço não existe ou você não tem acesso a ele.</p>
        <Link
          href="/dashboard"
          className="btn-submit"
          style={{ display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }}
        >
          Voltar ao início
        </Link>
      </div>
    </div>
  );
}
