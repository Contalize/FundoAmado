// "Quem pagou?" com um toque: a inicial de cada pessoa num círculo (a escolhida em cor de marca). Usado no formulário
// de lançamento e no fechamento da compra do Mercado.
export function ChipsPagador({
  opcoes,
  valor,
  onChange,
}: {
  opcoes: { id: string; nome: string }[];
  valor: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="chips" role="group" aria-label="Quem pagou">
      {opcoes.map((o) => {
        const ativo = o.id === valor;
        return (
          <button
            key={o.id}
            type="button"
            className="chip"
            aria-pressed={ativo}
            onClick={() => onChange(o.id)}
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <span
              aria-hidden
              style={{
                width: 20,
                height: 20,
                borderRadius: "50%",
                background: ativo ? "var(--teal-dk)" : "var(--card-bd)",
                color: ativo ? "#fff" : "var(--ink)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              {o.nome.trim().charAt(0).toUpperCase()}
            </span>
            {o.nome}
          </button>
        );
      })}
    </div>
  );
}
