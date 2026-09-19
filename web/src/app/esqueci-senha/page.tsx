"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export default function EsqueciSenhaPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(ev: FormEvent) {
    ev.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    });
    setLoading(false);

    if (resetError) {
      setError("Não foi possível enviar o e-mail. Tente novamente.");
      return;
    }
    setSent(true);
  }

  if (sent) {
    return (
      <div className="login-screen">
        <div className="card login-card">
          <div className="login-title">Verifique seu e-mail</div>
          <p className="login-subtitle">
            Se <strong>{email}</strong> tiver uma conta, enviamos um link para redefinir a
            senha.
          </p>
          <Link href="/login" className="login-switch-link">
            Voltar para o login
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="login-screen">
      <form className="card login-card" onSubmit={handleSubmit}>
        <div className="login-title">Esqueci minha senha</div>
        <div className="login-subtitle">
          Informe seu e-mail para receber o link de redefinição
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="email">
            E-mail
          </label>
          <input
            id="email"
            type="email"
            className="form-control"
            autoComplete="username"
            required
            value={email}
            onChange={(ev) => setEmail(ev.target.value)}
          />
        </div>

        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="btn-submit" disabled={loading}>
          {loading ? "Enviando..." : "Enviar link"}
        </button>

        <p className="login-switch">
          <Link href="/login">Voltar para o login</Link>
        </p>
      </form>
    </div>
  );
}
