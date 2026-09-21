// Barra de progresso (orçado x gasto, meta, etapa). `alerta` pinta de vermelho.
export function Progresso({ pct, alerta }: { pct: number; alerta?: boolean }) {
  const largura = Math.max(0, Math.min(100, pct));
  return (
    <div className="budget-bar" style={{ margin: "6px 0" }}>
      <div
        className="budget-fill casal"
        style={{
          width: `${largura.toFixed(0)}%`,
          background: alerta ? "var(--red)" : undefined,
        }}
      />
    </div>
  );
}
