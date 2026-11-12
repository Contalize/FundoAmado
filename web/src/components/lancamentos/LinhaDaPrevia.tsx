import type { Categoria } from "@/lib/supabase/types";
import type { LinhaImportada } from "@/lib/importar";
import { fmtBRL, fmtDataBR } from "@/lib/format";

interface Props {
  linha: LinhaImportada;
  existe: boolean; // já importada antes: fica desmarcada e travada
  marcada: boolean;
  possivelDuplicata?: boolean; // já há um lançamento igual (data, valor, tipo) feito à mão: vem desmarcada
  categoriaId: string;
  sugerida: boolean; // a categoria veio do histórico, não de uma escolha
  opcoes: Categoria[]; // categorias que servem ao tipo da linha
  onMarcar: (marcada: boolean) => void;
  onCategoria: (id: string) => void;
}

// Uma linha da prévia da importação: marcar/desmarcar, o que o banco informou e a categoria (editável).
export function LinhaDaPrevia({ linha: l, existe, marcada, possivelDuplicata, categoriaId, sugerida, opcoes, onMarcar, onCategoria }: Props) {
  const grupos = [...new Set(opcoes.map((c) => c.nivel1))];
  return (
    <li className={`importar-linha${marcada ? "" : " fora"}`}>
      <label className="importar-marca-area">
        <input
          type="checkbox"
          className="importar-marca"
          checked={marcada}
          disabled={existe}
          aria-label={`Importar ${l.descricao}`}
          onChange={(e) => onMarcar(e.target.checked)}
        />
      </label>
      <div className="importar-corpo">
        <div className="importar-topo">
          <span className="importar-desc">{l.descricao}</span>
          <span className={`importar-valor ${l.tipo === "Receita" ? "receita" : "despesa"}`}>
            {l.tipo === "Receita" ? "+" : "−"} {fmtBRL(l.valor)}
          </span>
        </div>
        <div className="list-meta">
          {fmtDataBR(l.data)} · {l.tipo}
          {existe && " · já importado"}
          {possivelDuplicata && " · possível duplicata (já lançado)"}
          {!existe && sugerida && " · categoria sugerida pelo histórico"}
        </div>
        {marcada && (
          <select
            className="form-control importar-categoria"
            aria-label={`Categoria de ${l.descricao}`}
            value={categoriaId}
            onChange={(e) => onCategoria(e.target.value)}
          >
            {grupos.map((g) => (
              <optgroup key={g} label={g}>
                {opcoes
                  .filter((c) => c.nivel1 === g)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        )}
      </div>
    </li>
  );
}
