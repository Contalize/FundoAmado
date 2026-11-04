"use client";

import { useOptimistic, useRef, useState, useTransition, type ClipboardEvent, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { adicionarItem } from "@/app/(app)/compras/actions";
import { SECOES, separarItens, type ItemAcabando, type ItemDeHistorico } from "@/lib/compras";

interface Props {
  listaId: string;
  // Itens que passaram do ritmo de compra e itens que costumam ir à lista, fora dela agora: um toque adiciona.
  acabando: ItemAcabando[];
  frequentes: ItemDeHistorico[];
  // Durante a compra (já há item no carrinho) as sugestões ficam recolhidas: a lista é que importa.
  recolherSugestoes: boolean;
}

// Digitar e dar Enter, várias vezes seguidas, ou vários itens de uma vez ("leite, pão, ovos"): o campo não é
// desabilitado (isso fecharia o teclado do celular) e é limpo na hora, sem esperar o servidor; o que está indo
// aparece logo abaixo. Se o servidor recusar, a mensagem diz qual item.
export function AdicionarItem({ listaId, acabando, frequentes, recolherSugestoes }: Props) {
  const [erro, setErro] = useState<string | null>(null);
  const [adicionados, setAdicionados] = useState<string[]>([]);
  const [enviando, marcarEnviando] = useOptimistic<string[], string[]>([], (atual, nomes) => [...atual, ...nomes]);
  const [, startTransition] = useTransition();
  const campo = useRef<HTMLInputElement>(null);

  function enviar(formData: FormData) {
    startTransition(async () => {
      marcarEnviando(separarItens(String(formData.get("nome") ?? "")));
      const { error } = await adicionarItem(listaId, formData);
      setErro(error);
    });
  }

  function aoEnviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (separarItens(String(new FormData(form).get("nome") ?? "")).length === 0) return;
    enviar(new FormData(form));
    form.reset();
    campo.current?.focus();
  }

  // Lista colada (WhatsApp, notas): o campo de uma linha juntaria as linhas num item só; vira "leite, pão, ovos".
  function aoColar(e: ClipboardEvent<HTMLInputElement>) {
    const colado = e.clipboardData.getData("text");
    if (!colado.includes("\n")) return;
    e.preventDefault();
    const el = e.currentTarget;
    const fim = el.selectionEnd ?? el.value.length;
    el.setRangeText(separarItens(colado).join(", "), el.selectionStart ?? fim, fim, "end");
  }

  function adicionarFrequente(item: ItemDeHistorico) {
    setAdicionados((atual) => [...atual, item.nome]);
    const formData = new FormData();
    formData.set("nome", item.nome);
    // Nome antigo com vírgula ("Arroz, feijão") vira mais de um item: aí cada um pega a seção pelo próprio nome.
    if (separarItens(item.nome).length === 1) formData.set("secao", item.secao);
    enviar(formData);
  }

  const faltando = acabando.filter((a) => !adicionados.includes(a.nome));
  const sugestoes = frequentes.filter((f) => !adicionados.includes(f.nome));
  const blocos = (
    <>
      {faltando.length > 0 && (
        <div className="compra-frequentes">
          <span className="compra-frequentes-titulo">Pode estar acabando</span>
          <div className="chips" role="group" aria-label="Itens que podem estar acabando">
            {faltando.map((a) => (
              <button
                key={a.nome}
                type="button"
                className="chip"
                title={`Costuma ser comprado a cada ${a.intervalo} dias`}
                aria-label={`Adicionar ${a.nome}: comprado há ${a.diasDesde} dias, costuma ser a cada ${a.intervalo}`}
                onClick={() => adicionarFrequente(a)}
              >
                <Plus size={14} aria-hidden /> {a.nome} <span className="compra-chip-meta">há {a.diasDesde} dias</span>
              </button>
            ))}
          </div>
        </div>
      )}
      {sugestoes.length > 0 && (
        <div className="compra-frequentes">
          <span className="compra-frequentes-titulo">Costumam ir na lista</span>
          <div className="chips" role="group" aria-label="Itens frequentes">
            {sugestoes.map((f) => (
              <button key={f.nome} type="button" className="chip" onClick={() => adicionarFrequente(f)}>
                <Plus size={14} aria-hidden /> {f.nome}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
  const totalSugestoes = faltando.length + sugestoes.length;

  return (
    <div className="card compra-add">
      <form onSubmit={aoEnviar}>
        <div className="compra-add-linha">
          <input
            ref={campo}
            name="nome"
            className="form-control"
            placeholder="Itens (ex.: leite, pão, ovos)"
            aria-label="Itens a comprar, separados por vírgula"
            maxLength={2000}
            autoComplete="off"
            enterKeyHint="done"
            onPaste={aoColar}
            required
          />
          <button type="submit" className="compra-add-btn" aria-label="Adicionar à lista">
            <Plus size={22} aria-hidden />
          </button>
        </div>
        <details className="compra-mais">
          <summary>Quantidade, preço e seção</summary>
          <div className="compra-mais-campos">
            <input
              name="quantidade"
              className="form-control"
              placeholder="Quantidade (ex.: 2 kg)"
              aria-label="Quantidade"
              maxLength={30}
              autoComplete="off"
            />
            <input
              name="preco"
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              className="form-control"
              placeholder="Preço em R$ (se vazio, usa o último)"
              aria-label="Preço"
            />
            <select name="secao" className="form-control" defaultValue="" aria-label="Seção do mercado">
              <option value="">Seção: automática</option>
              {SECOES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </details>
      </form>

      {enviando.length > 0 && <p className="list-meta">Adicionando {enviando.join(", ")}…</p>}

      {erro && (
        <p className="login-error" role="alert">
          {erro}
        </p>
      )}

      {totalSugestoes > 0 &&
        (recolherSugestoes ? (
          <details className="compra-mais">
            <summary>Sugestões ({totalSugestoes})</summary>
            {blocos}
          </details>
        ) : (
          blocos
        ))}
    </div>
  );
}
