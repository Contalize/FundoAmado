export function PlaceholderPane({ title }: { title: string }) {
  return (
    <div className="card">
      <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{title}</h2>
      <p style={{ fontSize: 13, color: "var(--grey)" }}>Em construção — chega na próxima fase.</p>
    </div>
  );
}
