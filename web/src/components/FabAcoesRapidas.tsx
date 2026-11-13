"use client";

import { Suspense, use, useId, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Barcode, Plus, QrCode, Receipt, ShoppingCart, SlidersHorizontal, TrendingUp, Upload, X, Zap } from "lucide-react";
import { excluirItem, processarCupomAutomatico } from "@/app/(app)/compras/actions";
import { adicionarRapidoNaPrimeiraLista } from "@/app/(app)/compras/despensa-actions";
import { excluirLancamento } from "@/app/(app)/lancamentos/actions";
import { lancarGastoRapidoTextoLivre } from "@/app/(app)/lancamentos/rapido-actions";
import { BarcodeScannerModal } from "@/components/compras/BarcodeScannerModal";
import { BotaoMicrofone } from "@/components/BotaoMicrofone";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { fmtBRL } from "@/lib/format";

// "Casal / Só eu" só existe com mais de uma pessoa na família: sozinho, todo lançamento é de quem lançou (a action
// garante). A promessa vem do layout sem segurar o menu; só este trecho espera por ela.
function EscolhaDeEscopo({
  emFamilia,
  escopo,
  setEscopo,
}: {
  emFamilia: Promise<boolean>;
  escopo: "casal" | "meu";
  setEscopo: (e: "casal" | "meu") => void;
}) {
  if (!use(emFamilia)) return null;
  return (
    <div className="chips" role="group" aria-label="Visibilidade do lançamento" style={{ marginTop: 8 }}>
      <button type="button" className="chip" aria-pressed={escopo === "casal"} onClick={() => setEscopo("casal")}>
        Casal (dividido)
      </button>
      <button type="button" className="chip" aria-pressed={escopo === "meu"} onClick={() => setEscopo("meu")}>
        Só eu (privado)
      </button>
    </div>
  );
}

export function FabAcoesRapidas({ emFamilia }: { emFamilia: Promise<boolean> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const idBase = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [scannerAberto, setScannerAberto] = useState(false);
  const [gastoTexto, setGastoTexto] = useState("");
  const [itemTexto, setItemTexto] = useState("");
  const [cupomTexto, setCupomTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [modo, setModo] = useState<"gasto" | "receita" | "item" | "cupom">("gasto");
  const [escopo, setEscopo] = useState<"casal" | "meu">("casal");

  function abrir() {
    setErro(null);
    setModo("gasto");
    setEscopo("casal");
    ref.current?.showModal();
  }

  function fechar() {
    ref.current?.close();
  }

  // 1. Quick Add de Gasto em Linha Única ("Padaria 45,90", "Uber 24,50 pix")
  function enviarGastoRapido(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const texto = gastoTexto.trim();
    if (!texto) return;
    setErro(null);

    startTransition(async () => {
      // Sem a escolha na tela (sozinho, ou a promessa ficou de antes de a outra pessoa entrar), vai como privado:
      // ninguém grava "casal" sem ter visto os botões.
      const escolhaVisivel = await emFamilia;
      const r = await chamarAction(() =>
        lancarGastoRapidoTextoLivre(texto, modo === "receita" ? "Receita" : "Despesa", escolhaVisivel ? escopo : "meu"),
      );
      if (r.error) {
        setErro(r.error);
      } else {
        setGastoTexto("");
        fechar();
        const idCriado = "id" in r ? r.id : undefined;
        const desc = "descricao" in r ? r.descricao : undefined;
        const val = "valor" in r ? r.valor : undefined;
        const categoria = "categoria" in r ? r.categoria : undefined;
        avisar(`${desc ?? "Gasto"} · ${val ? fmtBRL(val) : ""}${categoria ? ` em ${categoria}` : ""} ${modo === "receita" ? "recebido" : "lançado"}`, {
          rotulo: "Desfazer",
          aoTocar: () => {
            if (!idCriado) return;
            startTransition(async () => {
              await excluirLancamento(idCriado);
            });
          },
        });
      }
    });
  }

  // 2. Quick Add da Lista de Compras ("2 Leite Integral 5,90", "3kg Frango")
  function adicionarItemRapido(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const texto = itemTexto.trim();
    if (!texto) return;
    setErro(null);

    const fd = new FormData();
    fd.set("nome", texto);
    startTransition(async () => {
      const r = await chamarAction(() => adicionarRapidoNaPrimeiraLista(fd));
      if (r.error) {
        setErro(r.error);
      } else {
        setItemTexto("");
        fechar();
        const idsCriados = ("ids" in r ? r.ids : undefined) ?? [];
        const nomes = "nomes" in r ? r.nomes : undefined;
        avisar(`Na lista: ${nomes?.join(", ") ?? texto}`, {
          rotulo: "Desfazer",
          aoTocar: () => {
            startTransition(async () => {
              await Promise.all(idsCriados.map((id: string) => excluirItem(id)));
            });
          },
        });
      }
    });
  }

  // 3. Do Cupom Fiscal (NFC-e) para Tudo em Background
  function processarCupom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const texto = cupomTexto.trim();
    if (!texto) return;
    setErro(null);

    startTransition(async () => {
      const r = await chamarAction(() => processarCupomAutomatico(texto));
      if (r.error) {
        setErro(r.error);
      } else {
        setCupomTexto("");
        fechar();
        const idLanc = "lancamentoId" in r ? r.lancamentoId : undefined;
        const val = "valor" in r ? r.valor : undefined;
        avisar(`NFC-e lançada e lista baixada${val ? ` · ${fmtBRL(val)}` : ""}`, {
          rotulo: "Desfazer",
          aoTocar: () => {
            if (!idLanc) return;
            startTransition(async () => {
              await excluirLancamento(idLanc);
            });
          },
        });
      }
    });
  }

  return (
    <div className="tab-add-wrap">
      <button type="button" className="tab-add" onClick={abrir} aria-label="Lançar: gasto, receita, mercado ou cupom">
        <Plus size={24} aria-hidden />
        <span className="tab-add-texto">Lançar</span>
      </button>

      <dialog ref={ref} className="sheet" aria-labelledby={`${idBase}-titulo`}>
        <div className="sheet-head">
          <h2 id={`${idBase}-titulo`}>O que você quer lançar?</h2>
          <button type="button" className="sheet-close" aria-label="Fechar" onClick={fechar}>
            <X size={20} aria-hidden />
          </button>
        </div>

        {/* Um campo por vez: escolhe-se o tipo e só o formulário dele aparece. */}
        <div className="chips" role="group" aria-label="Tipo de lançamento">
          {(
            [
              ["gasto", "Gasto", Receipt],
              ["receita", "Receita", TrendingUp],
              ["item", "Item de mercado", ShoppingCart],
              ["cupom", "Cupom fiscal", QrCode],
            ] as const
          ).map(([id, nome, Icone]) => (
            <button
              key={id}
              type="button"
              className="chip"
              aria-pressed={modo === id}
              onClick={() => {
                setErro(null);
                setModo(id);
              }}
            >
              <Icone size={15} aria-hidden /> {nome}
            </button>
          ))}
        </div>

        {(modo === "gasto" || modo === "receita") && (
        <form onSubmit={enviarGastoRapido}>
          <label className="form-label" htmlFor={`${idBase}-gasto`}>
            {modo === "receita" ? "Receita: descrição e valor" : "Gasto: descrição, valor e, se quiser, a forma de pagamento"}
          </label>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <input
              id={`${idBase}-gasto`}
              className="form-control"
              style={{ flex: "1 1 180px", minWidth: 0 }}
              value={gastoTexto}
              onChange={(e) => setGastoTexto(e.target.value)}
              placeholder={modo === "receita" ? "Ex.: Salário 5000" : "Ex.: Padaria 45,90 pix"}
              autoComplete="off"
              autoFocus
            />
            <BotaoMicrofone
              onTranscricao={(falado) => setGastoTexto((atual) => (atual.trim() ? `${atual.trim()} ${falado}` : falado))}
              rotulo="Falar lançamento rápido"
            />
            <button
              type="submit"
              className="btn-submit"
              disabled={pending}
              style={{ width: "auto", padding: "0 14px", whiteSpace: "nowrap", flexShrink: 0 }}
            >
              {modo === "receita" ? "Adicionar receita" : "Adicionar gasto"}
            </button>
          </div>
          {/* Receita é sempre de quem lançou: a escolha é só para gasto. */}
          {modo === "gasto" && (
            <Suspense fallback={null}>
              <EscolhaDeEscopo emFamilia={emFamilia} escopo={escopo} setEscopo={setEscopo} />
            </Suspense>
          )}
        </form>
        )}

        {modo === "item" && (
        <form onSubmit={adicionarItemRapido}>
          <label className="form-label" htmlFor={`${idBase}-item`}>
            Adicionar à lista de mercado
          </label>
          <div style={{ display: "flex", gap: 6 }}>
            <input
              id={`${idBase}-item`}
              className="form-control"
              value={itemTexto}
              onChange={(e) => setItemTexto(e.target.value)}
              placeholder="Ex.: 2 Leite 5,90 ou 3kg Frango"
              autoComplete="off"
              autoFocus
            />
            <BotaoMicrofone
              onTranscricao={(falado) => setItemTexto((atual) => (atual.trim() ? `${atual.trim()} ${falado}` : falado))}
              rotulo="Falar item para a lista"
            />
            <button
              type="button"
              className="compra-add-btn"
              aria-label="Bipar produto com a câmera"
              title="Bipar produto (EAN)"
              onClick={() => {
                fechar();
                setScannerAberto(true);
              }}
              style={{ background: "var(--card-bg)", color: "var(--ink)", border: "1px solid var(--card-bd)" }}
            >
              <Barcode size={20} aria-hidden />
            </button>
            <button
              type="submit"
              className="row-action-btn pago"
              disabled={pending}
              style={{ minHeight: 44, padding: "0 12px" }}
            >
              + Lista
            </button>
          </div>
        </form>
        )}

        {modo === "cupom" && (
        <form onSubmit={processarCupom}>
          <label className="form-label" htmlFor={`${idBase}-cupom`}>
            Cupom fiscal (NFC-e): lança o gasto e marca os itens como comprados
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id={`${idBase}-cupom`}
              className="form-control"
              value={cupomTexto}
              onChange={(e) => setCupomTexto(e.target.value)}
              placeholder="Cole a URL SEFAZ ou 44 dígitos"
              autoComplete="off"
              autoFocus
            />
            <button
              type="submit"
              className="row-action-btn pago"
              disabled={pending}
              style={{ minHeight: 44, padding: "0 12px", whiteSpace: "nowrap" }}
            >
              <Zap size={14} aria-hidden /> Lançar cupom
            </button>
          </div>
        </form>
        )}

        {erro && (
          <p className="login-error" role="alert" style={{ marginTop: 10 }}>
            {erro}
          </p>
        )}

        {/* Outras portas, nomeadas: o que antes só se achava navegando pelo app. */}
        <p className="form-label" style={{ margin: "4px 0 0" }}>
          Outras opções
        </p>
        <div className="chips">
          <Link href="/lancamentos/novo" onClick={fechar} className="chip">
            <SlidersHorizontal size={15} aria-hidden /> Mais opções (parcelar, projeto…)
          </Link>
          <Link href="/lancamentos/transferir" onClick={fechar} className="chip">
            <ArrowLeftRight size={15} aria-hidden /> Transferir
          </Link>
          <Link href="/lancamentos/importar" onClick={fechar} className="chip">
            <Upload size={15} aria-hidden /> Importar extrato
          </Link>
        </div>
      </dialog>

      <BarcodeScannerModal
        aberto={scannerAberto}
        onFechar={() => setScannerAberto(false)}
        onProduto={({ ean, produto }) => {
          setScannerAberto(false);
          if (produto) {
            const nomeCompleto = [produto.nome, produto.marca].filter(Boolean).join(" - ").slice(0, 80);
            const entrada = produto.unidade ? `${produto.unidade} ${nomeCompleto}` : nomeCompleto;
            const fd = new FormData();
            fd.set("nome", entrada);
            fd.set("ean", ean);
            startTransition(async () => {
              const r = await chamarAction(() => adicionarRapidoNaPrimeiraLista(fd));
              if (r.error) {
                avisar(r.error);
              } else {
                const idsCriados = ("ids" in r ? r.ids : undefined) ?? [];
                avisar(`Bipado na lista: ${nomeCompleto}`, {
                  rotulo: "Desfazer",
                  aoTocar: () => {
                    startTransition(async () => {
                      await Promise.all(idsCriados.map((id: string) => excluirItem(id)));
                    });
                  },
                });
              }
            });
          } else {
            router.push("/compras");
          }
        }}
      />
    </div>
  );
}
