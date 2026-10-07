// Mostrado na troca de página enquanto o servidor busca os dados. Genérico de propósito:
// uma barra de mês e dois cartões servem a Início, Lançamentos, Projetos, Planejamento e Tarefas.
// O layout (src/app/(app)/layout.tsx) lê a sessão antes de renderizar, então no primeiro
// carregamento o esqueleto só aparece depois dele; na navegação entre abas aparece na hora.
export default function Loading() {
  return (
    <div role="status" aria-busy="true" aria-label="Carregando">
      <div className="skeleton" style={{ height: 44, borderRadius: 999, marginBottom: 14 }} />
      {[0, 1].map((i) => (
        <div className="card" key={i}>
          <div className="skeleton" style={{ height: 14, width: "40%", marginBottom: 14 }} />
          <div className="skeleton" style={{ height: 28, width: "65%", marginBottom: 12 }} />
          <div className="skeleton" style={{ height: 12, width: "85%" }} />
        </div>
      ))}
    </div>
  );
}
