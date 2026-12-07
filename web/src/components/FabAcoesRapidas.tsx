"use client";

import { Suspense, use, useId, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Barcode, ChevronRight, Plus, QrCode, ShoppingCart, TrendingDown, TrendingUp, Upload, X, Zap } from "lucide-react";
import { excluirItem, processarCupomAutomatico } from "@/app/(app)/compras/actions";
import { adicionarRapidoNaPrimeiraLista } from "@/app/(app)/compras/despensa-actions";
import { excluirLancamento } from "@/app/(app)/lancamentos/actions";
import { lancarGastoRapidoTextoLivre } from "@/app/(app)/lancamentos/rapido-actions";
import { BarcodeScannerModal } from "@/components/compras/BarcodeScannerModal";
import { BotaoMicrofone } from "@/components/BotaoMicrofone";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { moedaParaNumero } from "@/lib/form";
import { fmtBRL } from "@/lib/format";
import { normalizarDescricao } from "@/lib/lancamentos";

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
        De todos (dividido)
      </button>
      <button type="button" className="chip" aria-pressed={escopo === "meu"} onClick={() => setEscopo("meu")}>
        Só meu (privado)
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
  const [valorTexto, setValorTexto] = useState("");
  const valorDoBotao = moedaParaNumero(valorTexto) || 0;
  const [gastoTexto, setGastoTexto] = useState("");
  const [itemTexto, setItemTexto] = useState("");
  const [cupomTexto, setCupomTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  // Recusa que o formulário completo resolve (compra no crédito): o aviso de erro ganha o atalho "Detalhar".
  const [erroPedeDetalhar, setErroPedeDetalhar] = useState(false);
  const [modo, setModo] = useState<"gasto" | "receita" | "item" | "cupom">("gasto");
  // Padrão "Só meu" (D6, como o formulário completo): nada vai para o parceiro sem a pessoa escolher.
  const [escopo, setEscopo] = useState<"casal" | "meu">("meu");

  // "Detalhar": o formulário completo (data, conta, cartão, parcelas) já com o que foi digitado. Só preenche, não grava.
  const valorParaUrl = valorDoBotao > 0 ? valorDoBotao.toFixed(2) : "";
  const paramsDetalhar = new URLSearchParams({ tipo: modo === "receita" ? "Receita" : "Despesa" });
  if (valorParaUrl) paramsDetalhar.set("valor", valorParaUrl);
  if (gastoTexto.trim()) paramsDetalhar.set("descricao", gastoTexto.trim());
  if (modo === "gasto" && escopo === "casal") paramsDetalhar.set("escopo", "casal");
  const hrefDetalhar = `/lancamentos/novo?${paramsDetalhar}`;

  function trocarModo(novo: typeof modo) {
    setErro(null);
    setErroPedeDetalhar(false);
    setModo(novo);
  }

  function abrir() {
    trocarModo("gasto");
    setEscopo("meu");
    setValorTexto("");
    setGastoTexto("");
    setItemTexto("");
    setCupomTexto("");
    ref.current?.showModal();
    // Dentro do toque que abriu: é o que faz o teclado numérico subir (o autoFocus do React não vale num <dialog> já montado).
    document.getElementById(`${idBase}-valor`)?.focus();
  }

  function fechar() {
    ref.current?.close();
  }

  // 1. Quick Add de Gasto em Linha Única ("Padaria 45,90", "Uber 24,50 pix")
  function enviarGastoRapido(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // O valor vai em campo próprio: um "R$ 50" escrito na descrição não troca o valor que o botão mostra. Sem ele, o
    // servidor ainda o acha na descrição ("Padaria 45,90"). ",5" vira "0,5" e "45," vira "45", como o botão mostra.
    const valorDigitado = valorTexto.trim().replace(/^([.,])/, "0$1").replace(/[.,]$/, "");
    const texto = gastoTexto.trim();
    if (!texto && !valorDigitado) {
      setErro("Digite o valor (ex.: 45,90).");
      return;
    }
    setErro(null);
    setErroPedeDetalhar(false);

    startTransition(async () => {
      // Sem a escolha na tela (sozinho, ou a promessa ficou de antes de a outra pessoa entrar), vai como privado:
      // ninguém grava "casal" sem ter visto os botões.
      const escolhaVisivel = await emFamilia;
      const r = await chamarAction(() =>
        lancarGastoRapidoTextoLivre(
          texto,
          modo === "receita" ? "Receita" : "Despesa",
          escolhaVisivel ? escopo : "meu",
          valorDigitado || undefined,
        ),
      );
      if (r.error) {
        setErro(r.error);
        setErroPedeDetalhar("detalhar" in r && r.detalhar === true);
      } else {
        setGastoTexto("");
        setValorTexto("");
        fechar();
        const idCriado = "id" in r ? r.id : undefined;
        const desc = "descricao" in r ? r.descricao : undefined;
        const val = "valor" in r ? r.valor : undefined;
        const categoria = "categoria" in r ? r.categoria : undefined;
        // "Lançado: Padaria · R$ 45,90 · em Mercado." Sem as partes que faltam e sem repetir a categoria igual à descrição.
        const partes = [
          desc ?? (modo === "receita" ? "Receita" : "Gasto"),
          val ? fmtBRL(val) : null,
          categoria && normalizarDescricao(categoria) !== normalizarDescricao(desc ?? "") ? `em ${categoria}` : null,
        ].filter(Boolean);
        avisar(`${modo === "receita" ? "Recebido" : "Lançado"}: ${partes.join(" · ")}.`, {
          rotulo: "Desfazer",
          aoTocar: () => {
            if (!idCriado) return;
            startTransition(async () => {
              const { error } = await chamarAction(() => excluirLancamento(idCriado));
              if (error) avisar(error);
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
              const rs = await Promise.all(idsCriados.map((id: string) => chamarAction(() => excluirItem(id))));
              const falha = rs.find((r) => r.error);
              if (falha?.error) avisar(falha.error);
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
              const { error } = await chamarAction(() => excluirLancamento(idLanc));
              if (error) avisar(error);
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
          <h2 id={`${idBase}-titulo`}>
            {modo === "item" ? "Item de mercado" : modo === "cupom" ? "Cupom fiscal" : modo === "receita" ? "Nova receita" : "Novo gasto"}
          </h2>
          <button type="button" className="sheet-close" aria-label="Fechar" onClick={fechar}>
            <X size={20} aria-hidden />
          </button>
        </div>

        {/* Cor + ícone + sinal (DESIGN.md: cor nunca é o único sinal). As mesmas classes do formulário completo. */}
        <div className="tipo-grid" role="group" aria-label="Tipo de lançamento" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className={`tipo-btn ${modo === "gasto" ? "active-despesa" : ""}`}
            aria-pressed={modo === "gasto"}
            onClick={() => trocarModo("gasto")}
          >
            <TrendingDown size={18} aria-hidden /> − Gasto
          </button>
          <button
            type="button"
            className={`tipo-btn ${modo === "receita" ? "active-receita" : ""}`}
            aria-pressed={modo === "receita"}
            onClick={() => trocarModo("receita")}
          >
            <TrendingUp size={18} aria-hidden /> + Receita
          </button>
        </div>

        {(modo === "gasto" || modo === "receita") && (
        <form onSubmit={enviarGastoRapido} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <label className="form-label" htmlFor={`${idBase}-valor`}>
              Quanto?
            </label>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontSize: 24, fontWeight: 700, color: "var(--ink-3)" }} aria-hidden>
                R$
              </span>
              <input
                id={`${idBase}-valor`}
                className="form-control"
                style={{ fontSize: 36, fontWeight: 700, minHeight: 60, flex: 1, minWidth: 0 }}
                value={valorTexto}
                onChange={(e) => setValorTexto(e.target.value.replace(/[^\d.,]/g, ""))}
                inputMode="decimal"
                enterKeyHint="go"
                placeholder="0,00"
                autoComplete="off"
                autoFocus
              />
            </div>
          </div>
          <div>
            <label className="form-label" htmlFor={`${idBase}-gasto`}>
              O que foi?
            </label>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                id={`${idBase}-gasto`}
                className="form-control"
                style={{ flex: 1, minWidth: 0 }}
                value={gastoTexto}
                onChange={(e) => setGastoTexto(e.target.value)}
                placeholder={modo === "receita" ? "Ex.: Salário" : "Ex.: Padaria"}
                autoComplete="off"
                enterKeyHint="send"
              />
              <BotaoMicrofone
                onTranscricao={(falado) => setGastoTexto((atual) => (atual.trim() ? `${atual.trim()} ${falado}` : falado))}
                rotulo="Falar lançamento rápido"
              />
            </div>
          </div>
          {/* Receita é sempre de quem lançou (o servidor garante): a escolha é só para gasto. */}
          {modo === "gasto" ? (
            <Suspense fallback={null}>
              <EscolhaDeEscopo emFamilia={emFamilia} escopo={escopo} setEscopo={setEscopo} />
            </Suspense>
          ) : (
            <p className="form-hint" style={{ marginTop: 0 }}>
              Receita fica só sua.
            </p>
          )}
          <Link href={hrefDetalhar} onClick={fechar} className="card-link" style={{ marginTop: 0, alignSelf: "flex-start" }}>
            Detalhar: data, conta, cartão, parcelas <ChevronRight size={16} aria-hidden />
          </Link>
          <button type="submit" className="btn-submit" disabled={pending} style={{ minHeight: 52, fontSize: 17 }}>
            {pending
              ? "Lançando…"
              : `${modo === "receita" ? "Registrar receita" : "Lançar gasto"}${valorDoBotao > 0 ? ` ${fmtBRL(valorDoBotao)}` : ""}`}
          </button>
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
              style={{ flex: 1, minWidth: 0 }}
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
              style={{ flex: 1, minWidth: 0 }}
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
            {erroPedeDetalhar && (
              <>
                {" "}
                <Link href={hrefDetalhar} onClick={fechar} style={{ fontWeight: 700, color: "inherit" }}>
                  Detalhar com o que você digitou
                </Link>
              </>
            )}
          </p>
        )}

        {/* Outras portas, separadas do lançamento atual: não competem com o botão principal. */}
        <p
          id={`${idBase}-outras`}
          className="form-hint"
          style={{ marginTop: 16, paddingTop: 12, borderTop: "1px solid var(--card-bd)" }}
        >
          Outras formas de lançar
        </p>
        <div className="chips" role="group" aria-labelledby={`${idBase}-outras`} style={{ marginTop: 6 }}>
          {/* Mercado e cupom são gasto: somem no modo Receita. */}
          {modo !== "receita" && (
            <>
              <button type="button" className="chip" aria-pressed={modo === "item"} onClick={() => trocarModo("item")}>
                <ShoppingCart size={15} aria-hidden /> Item de mercado
              </button>
              <button type="button" className="chip" aria-pressed={modo === "cupom"} onClick={() => trocarModo("cupom")}>
                <QrCode size={15} aria-hidden /> Cupom fiscal
              </button>
            </>
          )}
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
                      const rs = await Promise.all(idsCriados.map((id: string) => chamarAction(() => excluirItem(id))));
                      const falha = rs.find((r) => r.error);
                      if (falha?.error) avisar(falha.error);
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
