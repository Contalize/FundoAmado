import { monograma } from "@/lib/monograma";

// Iniciais com a cor aproximada da marca (Nubank, iFood…) ou uma cor estável da paleta. Decorativo: o nome vem ao lado,
// em texto, então o leitor de tela o ignora. Só CSS e texto: nenhum logo, nenhuma imagem externa.
export function Monograma({ nome }: { nome: string }) {
  const m = monograma(nome);
  return (
    <span className="monograma" style={{ background: m.fundo, color: m.texto }} aria-hidden>
      {m.iniciais}
    </span>
  );
}
