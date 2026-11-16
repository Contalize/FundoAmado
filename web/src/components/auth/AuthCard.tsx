"use client";

import type { ReactNode } from "react";
import { Logo } from "@/components/Logo";

// Casca repetida das telas de autenticação (login, cadastro, esqueci/redefinir senha e /aceitar-termos).
// Com `action`, vira o próprio <form> do useActionState; sem ele, é só o card (telas de "e-mail enviado" e o aviso
// de link expirado, que não têm campo nenhum).
// Com `titulo`, desenha o cartão de entrada: logo (ou `icone`, nas telas de aviso), título, subtítulo e rodapé.
// Sem ele, o cartão centralizado de antes: /aceitar-termos monta o próprio cabeçalho.
export function AuthCard({
  action,
  titulo,
  subtitulo,
  icone,
  rodape,
  children,
}: {
  action?: (formData: FormData) => void;
  titulo?: string;
  subtitulo?: ReactNode;
  icone?: ReactNode;
  rodape?: ReactNode;
  children?: ReactNode;
}) {
  const classe = titulo ? "card login-card entrada" : "card login-card";
  const conteudo = titulo ? (
    <>
      <div className="entrada-topo">
        {icone ? (
          <span className="entrada-icone" aria-hidden>
            {icone}
          </span>
        ) : (
          <Logo className="logo-img--entrada" />
        )}
        <h1 className="entrada-titulo">{titulo}</h1>
        {subtitulo && <p className="entrada-sub">{subtitulo}</p>}
      </div>
      {children}
      {rodape && <p className="entrada-rodape">{rodape}</p>}
    </>
  ) : (
    children
  );

  return (
    <div className="login-screen">
      {action ? (
        // O React 19 limpa o formulário depois de toda action, mesmo quando ela devolve erro: senha errada apagava o
        // e-mail, e "as senhas não coincidem" apagava o cadastro inteiro. Cancelar o reset mantém o que foi digitado
        // (no sucesso a tela muda ou redireciona, então nada precisa ser limpo).
        <form className={classe} action={action} onReset={(e) => e.preventDefault()}>
          {conteudo}
        </form>
      ) : (
        <div className={classe}>{conteudo}</div>
      )}
    </div>
  );
}
