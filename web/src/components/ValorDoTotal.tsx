import { fmtBRL } from "@/lib/format";

// Valor dos totais em coluna estreita (390 px): quebra só entre "R$" e o número. O sinal fica colado ao "R$" e o
// número não se parte no meio dos dígitos.
export function ValorDoTotal({ valor, comMais = false }: { valor: number; comMais?: boolean }) {
  const texto = fmtBRL(valor);
  const inicioDoNumero = texto.search(/\d/);
  const prefixo = `${comMais && valor > 0 ? "+" : ""}${texto.slice(0, inicioDoNumero).trim()}`;
  return (
    <>
      <span className="valor-prefixo">{prefixo}</span> {texto.slice(inicioDoNumero)}
    </>
  );
}
