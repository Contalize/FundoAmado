"use client";

import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { criarLista } from "@/app/(app)/compras/actions";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { CamposDaLista, LISTA_SIMPLES, type Membro } from "./CamposDaLista";

// Nomes mais comuns, um toque para preencher (a pessoa pode escrever outro).
const ATALHOS = ["Mercado", "Churrasco", "Farmácia", "Casa", "Festa"];

interface Props {
  outros: { id: string; nome: string }[];
  // A família inteira (para escolher quem participa).
  membros: Membro[];
  // Sem nenhuma lista: o formulário aparece aberto no cartão, sem folha.
  primeira?: boolean;
}

// "Quem vê?": só com mais de uma pessoa na família. Todas marcadas = a família inteira (inclusive quem entrar depois).
function Campos({ outros, idBase, nome, setNome }: { outros: Props["outros"]; idBase: string; nome: string; setNome: (v: string) => void }) {
  return (
    <>
      <div className="form-group">
        <label className="form-label" htmlFor={`${idBase}-nome`}>
          Nome da lista
        </label>
        <input
          id={`${idBase}-nome`}
          name="nome"
          className="form-control"
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder="Ex.: Churrasco de sábado"
          maxLength={60}
          autoComplete="off"
          required
        />
        <div className="chips compra-atalhos" aria-label="Nomes comuns">
          {ATALHOS.map((a) => (
            <button key={a} type="button" className="chip" aria-pressed={nome === a} onClick={() => setNome(a)}>
              {a}
            </button>
          ))}
        </div>
      </div>
      {outros.length === 1 && (
        <label className="chip" style={{ marginBottom: 12 }}>
          <input type="checkbox" name="so_eu" style={{ accentColor: "var(--teal-dk)", margin: 0 }} />
          Só eu vejo esta lista
        </label>
      )}
      {outros.length > 1 && (
        <fieldset className="form-group" style={{ border: 0, padding: 0, margin: "0 0 12px" }}>
          <legend className="form-label">Quem vê esta lista?</legend>
          <input type="hidden" name="quem_ve" value="1" />
          <div className="chips">
            {outros.map((o) => (
              <label key={o.id} className="chip">
                <input type="checkbox" name="com" value={o.id} defaultChecked style={{ accentColor: "var(--teal-dk)", margin: 0 }} />
                {o.nome}
              </label>
            ))}
          </div>
          <p className="form-hint">Você sempre vê. Desmarque quem não deve ver a lista nem os itens dela.</p>
        </fieldset>
      )}
    </>
  );
}

// Cria a lista e já abre ela. No topo do Mercado, o chip "+ Nova lista" abre a folha; sem lista nenhuma, o formulário
// fica direto no cartão.
export function NovaLista({ outros, membros, primeira }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const idBase = useId();
  const router = useRouter();
  const [nome, setNome] = useState(primeira ? "Mercado" : "");
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [vez, setVez] = useState(0); // zera tipo, participantes e orçamento depois de criar

  function criar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const dados = new FormData(e.currentTarget);
    const form = e.currentTarget;
    startTransition(async () => {
      const r = await chamarAction(() => criarLista(dados));
      if (r.error) return setErro(r.error);
      setErro(null);
      ref.current?.close();
      form.reset();
      setNome("");
      setVez((v) => v + 1);
      avisar(`Lista "${dados.get("nome")}" criada.`, undefined, "ok");
      if ("id" in r && r.id) router.push(`/compras?lista=${r.id}`);
    });
  }

  const formulario = (
    <form onSubmit={criar} style={primeira ? { marginTop: 14 } : undefined}>
      <fieldset disabled={pending} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        <Campos outros={outros} idBase={idBase} nome={nome} setNome={setNome} />
        <CamposDaLista key={vez} membros={membros} inicial={LISTA_SIMPLES} idBase={idBase} />
        <button type="submit" className="btn-submit">
          Criar lista
        </button>
      </fieldset>
      {erro && (
        <p className="login-error" role="alert">
          {erro}
        </p>
      )}
    </form>
  );

  if (primeira) return formulario;

  return (
    <>
      <button
        type="button"
        className="chip compra-nova-lista"
        onClick={() => {
          setErro(null);
          ref.current?.showModal();
        }}
      >
        <Plus size={16} aria-hidden /> Nova lista
      </button>
      <dialog ref={ref} className="sheet" aria-labelledby={`${idBase}-titulo`}>
        <div className="sheet-head">
          <h2 id={`${idBase}-titulo`}>Nova lista</h2>
          <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </div>
        <p className="form-hint" style={{ margin: 0 }}>
          Uma lista para cada ocasião: o mercado do mês, o churrasco, a farmácia. Cada uma com seu carrinho e sua conta.
        </p>
        <div className="sheet-list">{formulario}</div>
      </dialog>
    </>
  );
}

// Com muitas listas, a faixa rola de lado: a lista aberta (ex.: a recém-criada, no fim) é trazida para a vista.
export function ListaAtualAVista({ listaId }: { listaId: string }) {
  useEffect(() => {
    document
      .querySelector<HTMLElement>('.compra-listas [aria-current="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [listaId]);
  return null;
}
