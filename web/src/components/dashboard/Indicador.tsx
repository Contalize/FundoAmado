import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

// Um número da faixa do Início: rótulo em cima, valor e contexto (children) embaixo. Com `href`, o bloco inteiro
// leva ao detalhe; "#..." é âncora na própria página e não precisa do roteador. `destaque`: o número-herói (a sobra),
// na largura toda e maior.
export function Indicador({
  rotulo,
  href,
  destaque,
  children,
}: {
  rotulo: string;
  href?: string;
  destaque?: boolean;
  children: ReactNode;
}) {
  const classe = `inicio-ind-item${destaque ? " destaque" : ""}`;
  const conteudo = (
    <>
      <span className="inicio-ind-rotulo">
        {rotulo}
        {href && <ArrowRight size={14} aria-hidden />}
      </span>
      {children}
    </>
  );
  if (!href) return <div className={classe}>{conteudo}</div>;
  return href.startsWith("#") ? (
    <a href={href} className={classe}>
      {conteudo}
    </a>
  ) : (
    <Link href={href} className={classe}>
      {conteudo}
    </Link>
  );
}
