export function MensagemErro({ erro }: { erro: string | null | undefined }) {
  if (!erro) return null;
  return (
    <p className="login-error" role="alert">
      {erro}
    </p>
  );
}
