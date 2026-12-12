"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Copy, Ellipsis, Trash2, X } from "lucide-react";
import { excluirLista } from "@/app/(app)/compras/actions";
import { duplicarLista, salvarOpcoesDaLista } from "@/app/(app)/compras/listas-actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { CamposDaLista, type DadosIniciais, type Membro } from "./CamposDaLista";

interface Props {
  listaId: string;
  nome: string;
  membros: Membro[];
  inicial: DadosIniciais;
  configura: boolean;
  podeExcluir: boolean;
}

// O "⋯" da lista aberta: opções, duplicar e excluir.
export function OpcoesDaLista({ listaId, nome, membros, inicial, configura, podeExcluir }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const idBase = useId();
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // Cada abertura remonta os campos com o que está gravado.
  const [vez, setVez] = useState(0);

  function abrir() {
    setErro(null);
    setVez((v) => v + 1);
    ref.current?.showModal();
  }

  function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    startTransition(async () => {
      const r = await chamarAction(() => salvarOpcoesDaLista(listaId, dados));
      if (r.error) return setErro(r.error);
      ref.current?.close();
      avisar("Lista salva.", undefined, "ok");
    });
  }

  function duplicar() {
    startTransition(async () => {
      const r = await chamarAction(() => duplicarLista(listaId));
      const id = "id" in r ? r.id : undefined;
      if (!id) return setErro(r.error);
      ref.current?.close();
      avisar(r.error ?? "Lista duplicada.", undefined, r.error ? undefined : "ok");
      router.push(`/compras?lista=${id}`);
    });
  }

  function excluir() {
    if (!window.confirm(`Excluir a lista "${nome}" e todos os itens dela?`)) return;
    startTransition(async () => {
      const r = await chamarAction(() => excluirLista(listaId));
      if (r.error) return setErro(r.error);
      ref.current?.close();
      router.push("/compras");
    });
  }

  return (
    <>
      <button type="button" className="compra-opcoes" aria-label={`Opções da lista ${nome}`} aria-haspopup="dialog" onClick={abrir}>
        <Ellipsis size={20} aria-hidden />
      </button>
      <dialog ref={ref} className="sheet" aria-labelledby={`${idBase}-titulo`}>
        <div className="sheet-head">
          <h2 id={`${idBase}-titulo`}>Opções · {nome}</h2>
          <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </div>
        <div className="sheet-list">
          <form key={vez} onSubmit={salvar}>
            <CamposDaLista membros={membros} inicial={inicial} idBase={idBase} configura={configura} />
            <button type="submit" className="btn-submit" disabled={pending}>
              Salvar
            </button>
          </form>
          {erro && (
            <p className="login-error" role="alert">
              {erro}
            </p>
          )}
          <div className="row-actions">
            <button type="button" className="row-action-btn" disabled={pending} onClick={duplicar}>
              <Copy size={16} aria-hidden /> Duplicar lista
            </button>
            {podeExcluir && (
              <button type="button" className="row-action-btn excluir" disabled={pending} onClick={excluir}>
                <Trash2 size={16} aria-hidden /> Excluir lista
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
