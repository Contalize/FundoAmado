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
        <form className="card login-card" action={action}>
          {children}
        </form>
      ) : (
        <div className="card login-card">{children}</div>
      )}
    </div>
  );
}
