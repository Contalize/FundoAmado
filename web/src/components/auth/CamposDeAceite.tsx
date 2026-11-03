// As duas caixas obrigatórias do cadastro e de /aceitar-termos. Os links abrem em outra aba para não perder o que já
// foi digitado no formulário.
export function CamposDeAceite() {
  return (
    <div className="aceite">
      <label className="aceite-item">
        <input type="checkbox" name="aceiteTermos" required />
        <span>
          Li e aceito os{" "}
          <a href="/termos" target="_blank" rel="noopener">
            Termos de Uso
          </a>{" "}
          e a{" "}
          <a href="/privacidade" target="_blank" rel="noopener">
            Política de Privacidade
          </a>
          .
        </span>
      </label>
      <label className="aceite-item">
        <input type="checkbox" name="maioridade" required />
        <span>Tenho 18 anos ou mais.</span>
      </label>
    </div>
  );
}
