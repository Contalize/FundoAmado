import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

// Um número da faixa do Início: rótulo em cima, valor e contexto (children) embaixo. Com `href`, o bloco inteiro
// leva ao detalhe; "#..." é âncora na própria página e não precisa do roteador.
export function Indicador({ rotulo, href, children }: { rotulo: string; href?: string; children: ReactNode }) {
  const conteudo = (
    <>
      <span className="inicio-ind-rotulo">
        {rotulo}
        {href && <ArrowRight size={14} aria-hidden />}
      </span>
      {children}
    </>
  );
  if (!href) return <div className="inicio-ind-item">{conteudo}</div>;
  return href.startsWith("#") ? (
    <a href={href} className="inicio-ind-item">
      {conteudo}
    </a>
  ) : (
    <Link href={href} className="inicio-ind-item">
      {conteudo}
    </Link>
  );
}
