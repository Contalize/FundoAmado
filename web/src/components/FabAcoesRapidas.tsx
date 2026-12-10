"use client";

import { useId, useRef, useState, useTransition, type FormEvent } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Barcode, Plus, QrCode, ShoppingCart, TrendingDown, TrendingUp, Upload, X, Zap } from "lucide-react";
import { excluirItem, lerCupom, type CupomLido } from "@/app/(app)/compras/actions";
import { adicionarRapidoNaPrimeiraLista } from "@/app/(app)/compras/despensa-actions";
import { excluirLancamento } from "@/app/(app)/lancamentos/actions";
import { excluirRecorrente } from "@/app/(app)/orcamento/actions";
import { dadosParaLancar, type DadosParaLancar } from "@/app/(app)/lancamentos/rapido-actions";
import { ConfirmarCupom } from "@/components/compras/ConfirmarCupom";
import { BarcodeScannerModal } from "@/components/compras/BarcodeScannerModal";
import { BotaoMicrofone } from "@/components/BotaoMicrofone";
import { LancamentoRapido, type Lancado } from "@/components/lancamentos/LancamentoRapido";
import { avisar } from "@/lib/avisos";
import { chamarAction } from "@/lib/chamar-action";
import { nomeCurto } from "@/lib/cadastros";
import { fmtBRL } from "@/lib/format";
import { normalizarDescricao } from "@/lib/lancamentos";

export function FabAcoesRapidas({ emFamilia }: { emFamilia: Promise<boolean> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const idBase = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [scannerAberto, setScannerAberto] = useState(false);
  const [itemTexto, setItemTexto] = useState("");
  const [cupomTexto, setCupomTexto] = useState("");
  // O cupom lido, esperando a confirmação: nada foi gravado ainda.
  const [cupom, setCupom] = useState<CupomLido | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [modo, setModo] = useState<"gasto" | "receita" | "item" | "cupom">("gasto");
  // Cada abertura monta o lançamento do zero (valor, categoria, conta… e o escopo volta a "Só meu").
  const [abertura, setAbertura] = useState(0);
  // Categorias, formas, contas e cartões: relidos a cada abertura; a lista anterior fica na tela enquanto isso.
  const [dados, setDados] = useState<DadosParaLancar | null>(null);
  const [erroDados, setErroDados] = useState<string | null>(null);

  function carregar() {
    setErroDados(null);
    void chamarAction(() => dadosParaLancar()).then((r) => {
      if (r.error || !("dados" in r) || !r.dados) setErroDados(r.error ?? "Não foi possível carregar as categorias.");
      else setDados(r.dados);
    });
  }

  function trocarModo(novo: typeof modo) {
    setErro(null);
    setCupom(null);
    setModo(novo);
  }

  function abrir() {
    // Síncrono: o campo de valor novo precisa existir antes do foco, ainda dentro do toque (é o que sobe o teclado).
    flushSync(() => {
      trocarModo("gasto");
      setAbertura((n) => n + 1);
      setItemTexto("");
      setCupomTexto("");
      setCupom(null);
    });
    ref.current?.showModal();
    document.getElementById(`${idBase}-valor`)?.focus();
    carregar();
  }

  function fechar() {
    ref.current?.close();
  }

  // 1. Gasto ou receita: grava pelo mesmo caminho do formulário completo; aqui só fecha e oferece o "Desfazer", que
  // apaga tudo o que o toque criou (as parcelas e, no débito automático que repete, o fixo).
  function aoLancar({ ids, recorrenteId, descricao, valor, categoria, detalhe, agendado, aviso }: Lancado) {
    fechar();
    const verbo = modo === "receita" ? "Recebido" : agendado ? "Agendado" : "Lançado";
    // "Lançado: Padaria · R$ 45,90 · em Alimentação › Padaria · do Nubank." Sem repetir a categoria igual à descrição.
    const partes = [
      descricao,
      fmtBRL(valor),
      categoria && normalizarDescricao(nomeCurto(categoria)) !== normalizarDescricao(descricao) ? `em ${categoria}` : null,
      detalhe || null,
    ].filter(Boolean);
    avisar(`${verbo}: ${partes.join(" · ")}.${aviso ? ` ${aviso}` : ""}`, {
      rotulo: "Desfazer",
      aoTocar: () => {
        if (ids.length === 0 && !recorrenteId) return;
        startTransition(async () => {
          // O fixo primeiro: se a rede cair no meio, não sobra um fixo ativo lançando o mês que vem.
          if (recorrenteId) {
            const { error } = await chamarAction(() => excluirRecorrente(recorrenteId));
            if (error) return avisar(error);
          }
          const rs = await Promise.all(ids.map((id) => chamarAction(() => excluirLancamento(id))));
          const falhou = rs.find((r) => r.error);
          if (falhou?.error) avisar(falhou.error);
        });
      },
    }, "ok");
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
        }, "ok");
      }
    });
  }

  // 3. Cupom fiscal (NFC-e): lê primeiro; quem grava é a confirmação (ConfirmarCupom).
  function processarCupom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const texto = cupomTexto.trim();
    if (!texto) return;
    setErro(null);
    setCupom(null);

    startTransition(async () => {
      const r = await chamarAction(() => lerCupom(texto));
      if (r.error || !("cupom" in r) || !r.cupom) setErro(r.error);
      else setCupom(r.cupom);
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
          <LancamentoRapido
            key={abertura}
            tipo={modo === "receita" ? "Receita" : "Despesa"}
            dados={dados}
            erroDados={erroDados}
            onRecarregar={carregar}
            emFamilia={emFamilia}
            idValor={`${idBase}-valor`}
            onLancado={aoLancar}
            onSair={fechar}
          />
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
        <>
        <form onSubmit={processarCupom}>
          <label className="form-label" htmlFor={`${idBase}-cupom`}>
            Cupom fiscal (NFC-e): confira antes de lançar
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id={`${idBase}-cupom`}
              className="form-control"
              style={{ flex: 1, minWidth: 0 }}
              value={cupomTexto}
              onChange={(e) => {
                setCupomTexto(e.target.value);
                setCupom(null);
              }}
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
              <Zap size={14} aria-hidden /> Ler cupom
            </button>
          </div>
        </form>
        {cupom && (
          <ConfirmarCupom
            key={cupomTexto}
            texto={cupomTexto.trim()}
            cupom={cupom}
            dados={dados}
            onFeito={() => {
              setCupomTexto("");
              setCupom(null);
              fechar();
            }}
          />
        )}
        </>
        )}

        {erro && (
          <p className="login-error" role="alert" style={{ marginTop: 10 }}>
            {erro}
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
                }, "ok");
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
