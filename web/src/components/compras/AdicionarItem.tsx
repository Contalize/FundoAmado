"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { adicionarItem } from "@/app/(app)/compras/actions";
import { SECOES, type ItemDeHistorico } from "@/lib/compras";

interface Props {
  listaId: string;
  // Itens que costumam ir à lista e não estão nela agora: um toque adiciona.
  frequentes: ItemDeHistorico[];
}

// Digitar e dar Enter, várias vezes seguidas: o campo não é desabilitado (isso fecharia o teclado do
// celular) e é limpo na hora, sem esperar o servidor. Se o servidor recusar, a mensagem diz qual item.
export function AdicionarItem({ listaId, frequentes }: Props) {
  const [erro, setErro] = useState<string | null>(null);
  const [adicionados, setAdicionados] = useState<string[]>([]);
  const [, startTransition] = useTransition();
  const campo = useRef<HTMLInputElement>(null);

  function enviar(formData: FormData) {
    startTransition(async () => {
      const { error } = await adicionarItem(listaId, formData);
      setErro(error);
    });
  }

  function aoEnviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!String(new FormData(form).get("nome") ?? "").trim()) return;
    enviar(new FormData(form));
    form.reset();
    campo.current?.focus();
  }

  function adicionarFrequente(item: ItemDeHistorico) {
    setAdicionados((atual) => [...atual, item.nome]);
    const formData = new FormData();
    formData.set("nome", item.nome);
    formData.set("secao", item.secao);
    enviar(formData);
  }

  const sugestoes = frequentes.filter((f) => !adicionados.includes(f.nome));

  return (
    <div className="card compra-add">
      <form onSubmit={aoEnviar}>
        <div className="compra-add-linha">
          <input
            ref={campo}
            name="nome"
            className="form-control"
            placeholder="Adicionar item (ex.: leite)"
            aria-label="Item a comprar"
            maxLength={80}
            autoComplete="off"
            enterKeyHint="done"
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

      {erro && (
        <p className="login-error" role="alert">
          {erro}
        </p>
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
    </div>
  );
}
