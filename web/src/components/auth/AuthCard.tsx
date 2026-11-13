"use client";

import type { ReactNode } from "react";

// Casca repetida das telas de autenticação (login, cadastro, esqueci/redefinir senha).
// Com `action`, vira o próprio <form> do useActionState; sem ele, é só o card (telas de
// "e-mail enviado" e o aviso de link expirado, que não têm campo nenhum).
export function AuthCard({
  action,
  children,
}: {
  action?: (formData: FormData) => void;
  children: ReactNode;
}) {
  return (
    <div className="login-screen">
      {action ? (
        // O React 19 limpa o formulário depois de toda action, mesmo quando ela devolve erro: senha errada apagava o
        // e-mail, e "as senhas não coincidem" apagava o cadastro inteiro. Cancelar o reset mantém o que foi digitado
        // (no sucesso a tela muda ou redireciona, então nada precisa ser limpo).
        <form className="card login-card" action={action} onReset={(e) => e.preventDefault()}>
          {children}
        </form>
      ) : (
        <div className="card login-card">{children}</div>
      )}
    </div>
  );
}
