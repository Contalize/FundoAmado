"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Plus, Search, X } from "lucide-react";
import type { Categoria, TipoLancamento } from "@/lib/supabase/types";
import { grupoDaNova, nomeCurto, porCategoria } from "@/lib/cadastros";
import { categoriaServeTipo, normalizarDescricao } from "@/lib/lancamentos";
import { criarCategoria } from "@/app/(app)/conta/cadastros-actions";
import { chamarAction } from "@/lib/chamar-action";
import { avisar } from "@/lib/avisos";
import { Chips } from "./Chips";

interface Props {
  id: string;
  // Já filtradas pelo tipo do lançamento; a busca por texto é feita aqui.
  categorias: Categoria[];
  // Ids das mais usadas (já na ordem), mostrados como atalhos.
  frequentes: string[];
  selecionada?: Categoria;
  // `criada`: veio do "criar" (nova, ou a mesma com outra grafia), não de um toque na lista.
  onSelect: (categoriaId: string, criada?: boolean) => void;
  // Decide o tipo da categoria criada aqui (receita ou despesa).
  tipo: TipoLancamento;
}

// Atalhos com as categorias mais usadas; "Outra…" abre a lista completa, por categoria e com busca, numa folha por cima
// da tela (<dialog> nativo: foco preso, Esc fecha, fundo inerte). "+ Nova" abre a mesma folha já no campo, para criar:
// o que a busca não acha é criado ali mesmo, dentro de uma categoria, sem perder o lançamento que está sendo digitado.
export function CategoriaPicker({ id, categorias, frequentes, selecionada, onSelect, tipo }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const [criarAberto, setCriarAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [criando, startTransition] = useTransition();

  const atalhos = useMemo(() => {
    const porId = new Map(categorias.map((c) => [c.id, c]));
    const lista = frequentes.map((f) => porId.get(f)).filter((c): c is Categoria => !!c);
    // A escolhida sempre aparece, mesmo fora das mais usadas.
    return selecionada && !lista.some((c) => c.id === selecionada.id) ? [selecionada, ...lista] : lista;
  }, [categorias, frequentes, selecionada]);

  const termo = busca.trim();
  // Sem acento e sem maiúscula: "farmacia" acha "Farmácia" e não oferece criar outra igual.
  const t = normalizarDescricao(termo);
  const grupos = useMemo(
    () =>
      porCategoria(
        t
          ? categorias.filter((c) => normalizarDescricao(c.nome).includes(t) || normalizarDescricao(c.nivel2).includes(t))
          : categorias,
      ),
    [categorias, t],
  );
  const maes = useMemo(() => porCategoria(categorias).map((g) => g.categoria), [categorias]);
  const jaExiste = !!t && categorias.some((c) => [c.nome, nomeCurto(c.nome), c.nivel2].some((n) => normalizarDescricao(n) === t));
  // A que o nome digitado já é, com outra grafia ("pedagio" → Pedágio): oferecida em vez de criar outra igual.
  const mesmaQueADigitada = t
    ? categorias.find((c) => normalizarDescricao(nomeCurto(c.nome)) === t || normalizarDescricao(c.nome) === t)
    : undefined;

  function abrir(paraCriar = false) {
    setBusca("");
    setErro(null);
    setCriarAberto(paraCriar);
    ref.current?.showModal();
    if (paraCriar) campo.current?.focus();
  }

  function escolher(c: Categoria, criada = false) {
    onSelect(c.id, criada);
    ref.current?.close();
  }

  // pai "" = categoria nova, sozinha.
  function criar(pai: string) {
    const fd = new FormData();
    fd.set("nome", termo);
    fd.set("pai", pai);
    fd.set("grupo", grupoDaNova(tipo, categorias.find((c) => c.nivel2 === pai)?.nivel1));
    // Já existe com outra grafia (ou outra pessoa acabou de criar): o servidor devolve a existente em vez de duplicar.
    fd.set("usarExistente", "1");
    setErro(null);
    startTransition(async () => {
      const r = await chamarAction(() => criarCategoria(fd));
      if (r.error || !("id" in r) || !r.id) {
        setErro(r.error ?? "Não foi possível criar a categoria.");
        return;
      }
      const existente = "existente" in r ? r.existente : undefined;
      if (existente && !categoriaServeTipo(existente.nivel1, tipo)) {
        setErro(`“${nomeCurto(existente.nome)}” já existe como ${existente.nivel1}. Use outro nome.`);
        return;
      }
      onSelect(r.id, true);
      ref.current?.close();
      if (existente) avisar(`“${nomeCurto(existente.nome)}” já existia e foi escolhida.`);
      else avisar(pai ? `“${termo}” criada em ${pai}.` : `Categoria “${termo}” criada.`);
    });
  }

  return (
    <>
      <Chips
        rotulo="Categoria"
        opcoes={atalhos.map((c) => ({ id: c.id, nome: nomeCurto(c.nome), completo: c.nome }))}
        valor={selecionada?.id ?? ""}
        onChange={onSelect}
      >
        <button type="button" id={id} className="chip outra" aria-haspopup="dialog" onClick={() => abrir()}>
          <Search size={16} aria-hidden /> Outra…
        </button>
        <button type="button" className="chip outra" aria-haspopup="dialog" onClick={() => abrir(true)}>
          <Plus size={16} aria-hidden /> Nova
        </button>
      </Chips>

      <dialog
        ref={ref}
        className="sheet"
        aria-labelledby={`${id}-titulo`}
        // Toque no fundo escuro (o próprio <dialog>, fora do conteúdo) fecha.
        onClick={(ev) => {
          if (ev.target === ev.currentTarget) ref.current?.close();
        }}
      >
        <div className="sheet-head">
          <h2 id={`${id}-titulo`}>{criarAberto ? "Nova categoria" : "Categoria"}</h2>
          <button type="button" className="sheet-close" aria-label="Fechar" onClick={() => ref.current?.close()}>
            <X size={20} aria-hidden />
          </button>
        </div>
        <input
          ref={campo}
          type="search"
          className="form-control"
          placeholder={criarAberto ? "Nome da nova categoria" : "Buscar ou criar categoria..."}
          aria-label="Buscar ou criar categoria"
          value={busca}
          onChange={(ev) => {
            setBusca(ev.target.value);
            setErro(null);
          }}
          autoComplete="off"
          spellCheck={false}
        />
        <div className="sheet-list">
          {grupos.map(({ categoria, itens }) => (
            <div key={categoria} role="group" aria-label={categoria}>
              <div className="cat-group-label" aria-hidden>
                {categoria}
              </div>
              {itens.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`cat-item ${selecionada?.id === c.id ? "active" : ""}`}
                  aria-pressed={selecionada?.id === c.id}
                  onClick={() => escolher(c)}
                >
                  {nomeCurto(c.nome)}
                </button>
              ))}
            </div>
          ))}
          {grupos.length === 0 && <p className="cat-group-label">Nenhuma categoria encontrada</p>}
          {!termo && <p className="form-hint" style={{ padding: "12px 14px" }}>Não achou? Digite o nome acima para criar.</p>}

          {mesmaQueADigitada && (
            <div style={{ padding: "12px 14px" }}>
              <p className="form-hint">
                “{nomeCurto(mesmaQueADigitada.nome)}” já existe
                {mesmaQueADigitada.nivel2 !== nomeCurto(mesmaQueADigitada.nome) ? ` em ${mesmaQueADigitada.nivel2}` : ""}.
              </p>
              <button type="button" className="chip" onClick={() => escolher(mesmaQueADigitada, true)}>
                Usar “{nomeCurto(mesmaQueADigitada.nome)}”
              </button>
            </div>
          )}

          {termo && !jaExiste && (
            <div role="group" aria-label={`Criar “${termo}”`} style={{ padding: "12px 14px" }}>
              <p className="form-label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Plus size={16} aria-hidden /> Criar “{termo}” dentro de:
              </p>
              <div className="chips">
                <button type="button" className="chip" disabled={criando} onClick={() => criar("")}>
                  Nenhuma (categoria nova)
                </button>
                {maes.map((m) => (
                  <button key={m} type="button" className="chip" disabled={criando} onClick={() => criar(m)}>
                    {m}
                  </button>
                ))}
              </div>
              <p className="form-hint">
                O nome da categoria fica visível para toda a família. O gasto em si continua como você escolher: “Só meu” ou
                “De todos”.
              </p>
              {erro && (
                <p className="login-error" role="alert">
                  {erro}
                </p>
              )}
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
