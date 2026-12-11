"use client";

import { Suspense, use, useState, useSyncExternalStore, useTransition, type FormEvent, type MouseEvent, type PointerEvent } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { criarLancamentoRapido } from "@/app/(app)/lancamentos/actions";
import type { DadosParaLancar } from "@/app/(app)/lancamentos/rapido-actions";
import { BotaoMicrofone } from "@/components/BotaoMicrofone";
import { nomeCurto } from "@/lib/cadastros";
import { faturasPossiveis } from "@/lib/cartoes";
import { chamarAction } from "@/lib/chamar-action";
import { contaServeResp } from "@/lib/contas";
import { vencimentoDoFixo } from "@/lib/fixos";
import { moedaParaNumero } from "@/lib/form";
import { fmtBRL, fmtDataBR } from "@/lib/format";
import {
  contaSugerida,
  contasQueServem,
  lugaresParaEscolher,
  perguntaDoLugar,
  previaDoParcelamento,
  regraDaForma,
} from "@/lib/lancamento-rapido";
import { categoriaServeTipo, categoriaSugerida, ehCredito, interpretarTextoLivre, statusDaFixa } from "@/lib/lancamentos";
import { hojeSP } from "@/lib/periodo";
import type { TipoLancamento } from "@/lib/supabase/types";
import { CategoriaPicker } from "./CategoriaPicker";
import { projetosDoPeriodo } from "@/lib/projetos";
import { Chips } from "./Chips";
import { guardarFormaRecente, lerFormaRecente, semAssinatura } from "./LancamentoForm";

type Escopo = "casal" | "meu";
const PARCELAS_RAPIDAS = [1, 2, 3, 6, 10, 12];

// "De todos / Só meu" só existe com mais de uma pessoa na família: sozinho, todo lançamento é de quem lançou (a action
// garante). A promessa vem do layout sem segurar o menu; só este trecho espera por ela.
function EscolhaDeEscopo({
  emFamilia,
  escopo,
  setEscopo,
}: {
  emFamilia: Promise<boolean>;
  escopo: Escopo;
  setEscopo: (e: Escopo) => void;
}) {
  if (!use(emFamilia)) return null;
  return (
    <div className="chips" role="group" aria-label="Visibilidade do lançamento">
      <button type="button" className="chip" aria-pressed={escopo === "casal"} onClick={() => setEscopo("casal")}>
        De todos (dividido)
      </button>
      <button type="button" className="chip" aria-pressed={escopo === "meu"} onClick={() => setEscopo("meu")}>
        Só meu (privado)
      </button>
    </div>
  );
}

// Par de escolhas exclusivas (Já paguei / Agendar; Só este mês / Repete todo mês).
function Par({ rotulo, a, b, emB, onChange }: { rotulo: string; a: string; b: string; emB: boolean; onChange: (b: boolean) => void }) {
  return (
    <div className="chips" role="group" aria-label={rotulo}>
      <button type="button" className="chip" aria-pressed={!emB} onClick={() => onChange(false)}>
        {a}
      </button>
      <button type="button" className="chip" aria-pressed={emB} onClick={() => onChange(true)}>
        {b}
      </button>
    </div>
  );
}

export interface Lancado {
  ids: string[];
  recorrenteId?: string;
  descricao: string;
  valor: number;
  categoria?: string;
  // "3x no Visa", "vence 15/01", "todo dia 5", "do Nubank": o que o aviso confirma além do valor.
  detalhe: string;
  agendado: boolean;
  // Lançou, mas algo ao redor não saiu (o fixo ficou pausado): vai no aviso.
  aviso?: string;
}

interface Props {
  tipo: TipoLancamento;
  // null enquanto carrega (o valor e a descrição já podem ser digitados).
  dados: DadosParaLancar | null;
  erroDados: string | null;
  onRecarregar: () => void;
  emFamilia: Promise<boolean>;
  // Id do campo de valor: o modal foca nele no toque que abre (é o que sobe o teclado numérico).
  idValor: string;
  onLancado: (l: Lancado) => void;
  // "Detalhar" e os atalhos de cadastro saem do modal.
  onSair: () => void;
}

// Lançamento do "+": valor, descrição, categoria (com subcategoria), como pagou e de onde saiu, com o que cada forma pede
// (lib/lancamento-rapido): Pix, débito e dinheiro saem de uma conta; crédito vai para um cartão, à vista ou parcelado,
// na fatura; boleto é pago agora ou agendado; débito automático pode repetir todo mês. Grava pelo mesmo caminho do
// formulário completo (criarLancamentoRapido), que confere as mesmas regras. Observação e outra fatura ficam no "Detalhar".
export function LancamentoRapido({ tipo, dados, erroDados, onRecarregar, emFamilia, idValor, onLancado, onSair }: Props) {
  const [pending, startTransition] = useTransition();
  const hoje = hojeSP();
  // "Quando?": hoje, ou um dia passado (lançar o extrato e a fatura).
  const [dataEscolhida, setDataEscolhida] = useState(hoje);
  const [valorTexto, setValorTexto] = useState("");
  const [descricao, setDescricao] = useState("");
  const [categoriaEscolhida, setCategoriaEscolhida] = useState("");
  const [categoriaTocada, setCategoriaTocada] = useState(false);
  // "Onde foi?": o local vale para a categoria em que foi escolhido (trocar a categoria o descarta).
  const [lugar, setLugar] = useState("");
  const [lugarCategoria, setLugarCategoria] = useState("");
  const [lugarLivre, setLugarLivre] = useState(false);
  // Descrição preenchida pelo toque num local: trocar de local a troca junto; editada à mão, fica.
  const [descricaoAuto, setDescricaoAuto] = useState<string | null>(null);
  const [formaEscolhida, setFormaEscolhida] = useState<string | null>(null);
  const [contaEscolhida, setContaEscolhida] = useState("");
  const [cartaoEscolhido, setCartaoEscolhido] = useState("");
  const [parcelas, setParcelas] = useState(1);
  const [parcelasLivre, setParcelasLivre] = useState(false);
  const [agendar, setAgendar] = useState(false);
  const [vencimento, setVencimento] = useState("");
  const [repetir, setRepetir] = useState(false);
  const [dia, setDia] = useState(String(Number(hoje.slice(8, 10))));
  // Padrão "Só meu" (D6, como o formulário completo): nada vai para o parceiro sem a pessoa escolher.
  const [escopo, setEscopo] = useState<Escopo>("meu");
  // "Faz parte de…?": nunca marcado sozinho; trocar o escopo desmarca (o projeto de lá não serve aqui).
  const [projetoEscolhido, setProjetoEscolhido] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const formaRecente = useSyncExternalStore(semAssinatura, lerFormaRecente, () => "");

  const receita = tipo === "Receita";
  const respType = !receita && escopo === "casal" ? "casal" : "member";
  const categorias = dados?.categorias ?? [];
  const categoriasDoTipo = categorias.filter((c) => categoriaServeTipo(c.nivel1, tipo));
  // Sem escolha, a categoria vem do histórico da descrição ("Padaria" → a de sempre); escolhida, fica a escolhida.
  const sugerida = !categoriaTocada && dados ? categoriaSugerida(dados.porDescricao, descricao.trim()) : null;
  const categoriaId = [sugerida, categoriaEscolhida].find((id) => id && categoriasDoTipo.some((c) => c.id === id)) ?? "";
  const categoria = categoriasDoTipo.find((c) => c.id === categoriaId);
  // Receita não tem "Onde foi?" (a origem já é o "De onde veio?").
  const lugarDaCategoria = !receita && !!categoriaId && lugarCategoria === categoriaId;
  const lugarAtivo = lugarDaCategoria ? lugar.trim() : "";
  const livreAtivo = lugarDaCategoria && lugarLivre;
  const perguntaLugar = perguntaDoLugar(categoria?.nome);
  const lugaresOferecidos =
    !receita && categoria && dados
      ? lugaresParaEscolher(categoria.nome, dados.lugaresPorCategoria[categoria.id] ?? [], livreAtivo ? "" : lugarAtivo)
      : [];

  // Receita não cai em Crédito. Sem escolha: a da última compra, senão Pix, senão a primeira.
  const formasDoTipo = (dados?.formas ?? []).filter((f) => !receita || !ehCredito(f.nome));
  const formaId =
    [formaEscolhida, formaRecente].find((id) => id && formasDoTipo.some((f) => f.id === id)) ??
    (formasDoTipo.find((f) => f.nome.toLowerCase().includes("pix")) ?? formasDoTipo[0])?.id ??
    "";
  const formaNome = formasDoTipo.find((f) => f.id === formaId)?.nome;
  const regra = regraDaForma(formaNome, tipo);
  const agendarAtivo = regra.podeAgendar && agendar;
  const repetirAtivo = regra.podeRepetir && repetir;
  // O fixo nasce no dia do débito deste mês, não na data escolhida.
  const data = repetirAtivo ? hoje : dataEscolhida || hoje;
  const parcelasAtivas = regra.podeParcelar ? parcelas : 1;

  // Conta: obrigatória fora do crédito; já vem a da última vez com esta forma (ou a carteira, no dinheiro).
  const contasPermitidas = contasQueServem(dados?.contas ?? [], respType, repetirAtivo);
  const contaId = contasPermitidas.some((c) => c.id === contaEscolhida)
    ? contaEscolhida
    : contaSugerida({ contas: contasPermitidas, formaId, formaNome, porForma: dados?.contaPorForma ?? {} });
  const conta = contasPermitidas.find((c) => c.id === contaId);

  // Cartão: só no crédito, com a regra de escopo das contas; já vem o último usado (ou o único).
  const cartoesDoEscopo = (dados?.cartoes ?? []).filter((c) => contaServeResp(c, respType));
  const cartaoId =
    regra.origem !== "cartao"
      ? ""
      : ([cartaoEscolhido, dados?.cartaoRecente].find((id) => id && cartoesDoEscopo.some((c) => c.id === id)) ??
        (cartoesDoEscopo.length === 1 ? cartoesDoEscopo[0].id : ""));
  const cartao = cartoesDoEscopo.find((c) => c.id === cartaoId);
  // A fatura do fechamento (a do meio): a mesma que a action usa.
  const fatura = cartao ? faturasPossiveis(data, cartao.dia_fechamento, cartao.dia_vencimento)[1] : null;

  const valorNum = moedaParaNumero(valorTexto.replace(/^([.,])/, "0$1").replace(/[.,]$/, "")) || 0;
  const previa =
    cartao && fatura && valorNum > 0 && parcelasAtivas > 1
      ? previaDoParcelamento({
          total: valorNum,
          parcelas: parcelasAtivas,
          hoje: data,
          primeiraFatura: fatura,
          diaVencimento: cartao.dia_vencimento,
        })
      : null;

  const diaNum = Number(dia);
  const diaValido = Number.isInteger(diaNum) && diaNum >= 1 && diaNum <= 31;
  const vencimentoDoMes = diaValido ? vencimentoDoFixo(diaNum, Number(hoje.slice(5, 7)), Number(hoje.slice(0, 4))) : null;

  // Projetos do período da data, do mesmo escopo, só em gasto avulso (o fixo não guarda projeto).
  const projetosSugeridos =
    !receita && !repetirAtivo && dados ? projetosDoPeriodo(dados.projetos, data, respType, dados.memberId) : [];
  const projetoId = projetosSugeridos.some((p) => p.id === projetoEscolhido) ? projetoEscolhido : "";

  function trocarEscopo(novo: Escopo) {
    setEscopo(novo);
    if (novo !== escopo) setProjetoEscolhido("");
  }

  // "Detalhar": o formulário completo com o que já foi escolhido (forma pela lembrança da última). Só preenche.
  const params = new URLSearchParams({ tipo, escopo: respType === "casal" ? "casal" : "meu" });
  if (valorNum > 0) params.set("valor", valorNum.toFixed(2));
  if (data !== hoje) params.set("data", data);
  if (descricao.trim()) params.set("descricao", descricao.trim());
  if (categoriaId) params.set("categoria", categoriaId);
  if (lugarAtivo) params.set("onde", lugarAtivo);
  if (projetoId) params.set("projeto", projetoId);
  const hrefDetalhar = `/lancamentos/novo?${params}`;

  function escolherCategoria(id: string, criada = false) {
    setCategoriaEscolhida(id);
    setCategoriaTocada(true);
    setErro(null);
    // Categoria criada agora (ou a mesma com outra grafia): o "Onde foi?" já escolhido vai junto, não se perde.
    if (criada && lugarDaCategoria) setLugarCategoria(id);
    // Criada agora no "Outra…": ainda não está na lista lida ao abrir.
    if (!categorias.some((c) => c.id === id)) onRecarregar();
  }

  // Toque num local (ou o texto do "Outro…"): fixa a categoria em que foi escolhido e, se a descrição está vazia ou
  // veio de outro toque, ela acompanha ("iFood" → "Rappi"). Tocar de novo no mesmo local desmarca.
  function escolherLugar(nome: string, livre = false) {
    const desmarcar = !livre && nome === lugarAtivo;
    const novo = desmarcar ? "" : nome;
    setLugar(novo);
    setLugarCategoria(categoriaId);
    setLugarLivre(livre);
    setCategoriaEscolhida(categoriaId);
    setCategoriaTocada(true);
    setErro(null);
    if (!descricao.trim() || descricao === descricaoAuto) {
      setDescricao(novo);
      setDescricaoAuto(novo);
    }
  }

  // "Uber 24,50 pix" (digitado ou falado): o valor, a forma e a categoria saem do texto e aparecem nos campos antes de
  // lançar. Com o valor já no campo, nenhum número do texto é valor ("2 pães" segue "2 pães").
  // Devolve true quando tirou do texto o valor ou a forma: dinheiro que a pessoa ainda não viu no campo.
  function aplicarTexto(texto: string): boolean {
    // Descrição que veio do toque num local ("99") não é texto a interpretar (viraria o valor).
    if (!dados || !texto.trim() || texto === descricaoAuto) return false;
    const temValor = valorNum > 0;
    const lido = interpretarTextoLivre(texto, {
      formas: formasDoTipo,
      categorias: categoriasDoTipo,
      porDescricao: dados.porDescricao,
      tipo,
      semValor: temValor,
    });
    if (!temValor && lido.valor) setValorTexto(lido.valor.toFixed(2).replace(".", ","));
    if (lido.formaPagamentoId) setFormaEscolhida(lido.formaPagamentoId);
    if (lido.categoriaId && !categoriaTocada) setCategoriaEscolhida(lido.categoriaId);
    const mudouDinheiro = !!((lido.valor && !temValor) || lido.formaPagamentoId);
    if (mudouDinheiro) setDescricao(lido.descricao);
    return mudouDinheiro;
  }

  // Com o cursor na descrição, o toque numa ação (botão ou link) não pode tirar o foco: o onBlur preencheria a categoria,
  // tudo abaixo desceria e o clique cairia no formulário (o 1º toque se perdia, em qualquer ação abaixo da descrição).
  // O foco fica; o texto entra no próprio clique, antes da ação tocada. pointerdown vem antes do mousedown sintético do
  // toque, e cancelá-lo não impede o clique.
  const idDescricao = `${idValor}-desc`;
  const tocouAcao = (alvo: EventTarget) => alvo instanceof Element && alvo.closest("button, a") !== null;

  function segurarFoco(e: PointerEvent<HTMLFormElement>) {
    if (document.activeElement?.id === idDescricao && tocouAcao(e.target)) e.preventDefault();
  }

  function textoAntesDoClique(e: MouseEvent<HTMLFormElement>) {
    if (document.activeElement?.id !== idDescricao || !tocouAcao(e.target)) return;
    let conferir = false;
    flushSync(() => {
      conferir = aplicarTexto(descricao);
    });
    // Se do texto saiu valor ou forma, o lançar só mostra os campos e o próximo toque lança.
    if (conferir && e.target instanceof Element && e.target.closest('button[type="submit"]')) e.preventDefault();
    // O clique já foi entregue ao alvo: o teclado fecha, como fechava antes. O microfone fica ao lado do campo e o mantém.
    const campo = document.getElementById(idDescricao);
    if (campo && !(e.target instanceof Node && campo.parentElement?.contains(e.target))) campo.blur();
  }

  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!(valorNum > 0)) {
      setErro("Digite o valor (ex.: 45,90).");
      document.getElementById(idValor)?.focus();
      return;
    }
    if (!dados) return;
    const falta = !categoria
      ? "Escolha a categoria."
      : !formaId
        ? receita
          ? "Escolha como recebeu."
          : "Escolha como pagou."
        : regra.origem === "cartao" && !cartaoId
          ? "Escolha o cartão."
          : regra.origem === "conta" && !contaId
            ? receita
              ? "Escolha a conta onde entrou."
              : "Escolha a conta de onde saiu."
            : !repetirAtivo && !dataEscolhida
              ? "Informe a data em “Quando?”."
              : data > hoje
              ? "Informe uma data até hoje."
              : agendarAtivo && !vencimento
              ? "Informe o vencimento."
              : repetirAtivo && !diaValido
                ? "Dia do débito inválido."
                : regra.podeParcelar && !(parcelas >= 1 && parcelas <= 48)
                  ? "Parcelas: de 1 a 48."
                  : null;
    if (falta || !categoria) {
      setErro(falta);
      return;
    }
    setErro(null);
    guardarFormaRecente(formaId);
    const desc = descricao.trim() || nomeCurto(categoria.nome);
    const fd = new FormData();
    fd.set("tipo", tipo);
    fd.set("valor", valorNum.toFixed(2));
    fd.set("descricao", desc);
    fd.set("categoriaId", categoria.id);
    fd.set("formaPagamentoId", formaId);
    fd.set("respType", respType);
    fd.set("data", data);
    if (lugarAtivo) fd.set("fornecedor", lugarAtivo);
    if (projetoId) fd.set("projetoId", projetoId);
    if (contaId && regra.origem === "conta") fd.set("contaId", contaId);
    if (cartaoId) fd.set("cartaoId", cartaoId);
    if (regra.podeParcelar) fd.set("parcelas", String(parcelasAtivas));
    if (agendarAtivo) {
      fd.set("agendar", "1");
      fd.set("vencimento", vencimento);
    }
    if (repetirAtivo) {
      fd.set("repetir", "1");
      fd.set("dia", String(diaNum));
    }
    const detalhe = cartao
      ? parcelasAtivas > 1
        ? `${parcelasAtivas}x no ${cartao.nome}`
        : `no ${cartao.nome}`
      : agendarAtivo
        ? `vence ${fmtDataBR(vencimento)}, sai do ${conta?.nome ?? ""}`
        : repetirAtivo
          ? `todo dia ${diaNum}, do ${conta?.nome ?? ""}`
          : conta
            ? `${receita ? "no" : "do"} ${conta.nome}`
            : "";
    startTransition(async () => {
      const r = await chamarAction(() => criarLancamentoRapido(fd));
      if (r.error) {
        setErro(r.error);
        return;
      }
      onLancado({
        ids: "ids" in r ? (r.ids ?? []) : [],
        recorrenteId: "recorrenteId" in r ? r.recorrenteId : undefined,
        descricao: desc,
        valor: valorNum,
        categoria: categoria.nome,
        detalhe,
        agendado: agendarAtivo,
        aviso: "aviso" in r ? r.aviso : undefined,
      });
    });
  }

  // Sem conta (ou cartão) que sirva: o atalho para cadastrar, no lugar das escolhas.
  const semOrigem = (texto: string, href: string, rotulo: string) => (
    <p className="form-hint">
      {texto}{" "}
      <Link href={href} onClick={onSair} style={{ fontWeight: 700 }}>
        {rotulo}
      </Link>
    </p>
  );

  return (
    <form onSubmit={enviar} onPointerDown={segurarFoco} onClickCapture={textoAntesDoClique} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div>
        <label className="form-label" htmlFor={idValor}>
          Quanto?
        </label>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
          <span style={{ fontSize: 24, fontWeight: 700, color: "var(--ink-3)" }} aria-hidden>
            R$
          </span>
          <input
            id={idValor}
            className="form-control"
            style={{ fontSize: 36, fontWeight: 700, minHeight: 60, flex: 1, minWidth: 0 }}
            value={valorTexto}
            onChange={(e) => setValorTexto(e.target.value.replace(/[^\d.,]/g, ""))}
            inputMode="decimal"
            enterKeyHint="next"
            placeholder="0,00"
            autoComplete="off"
          />
        </div>
      </div>

      <div>
        <label className="form-label" htmlFor={`${idValor}-desc`}>
          {receita ? "De onde veio?" : "O que foi?"}
        </label>
        <div style={{ display: "flex", gap: 6 }}>
          <input
            id={idDescricao}
            className="form-control"
            style={{ flex: 1, minWidth: 0 }}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            onBlur={(e) => aplicarTexto(e.target.value)}
            placeholder={receita ? "Ex.: Salário" : "Ex.: Padaria"}
            autoComplete="off"
            maxLength={200}
          />
          <BotaoMicrofone
            onTranscricao={(falado) => {
              const texto = descricao.trim() ? `${descricao.trim()} ${falado}` : falado;
              setDescricao(texto);
              aplicarTexto(texto);
            }}
            rotulo="Falar o lançamento"
          />
        </div>
      </div>

      {!repetirAtivo && (
        <div>
          <label className="form-label" htmlFor={`${idValor}-data`}>
            Quando?
          </label>
          <input
            id={`${idValor}-data`}
            type="date"
            className="form-control"
            style={{ maxWidth: 200 }}
            value={dataEscolhida}
            min="2000-01-01"
            max={hoje}
            onChange={(e) => {
              setDataEscolhida(e.target.value);
              setErro(null);
            }}
          />
        </div>
      )}

      {erroDados ? (
        <p className="login-error" role="alert">
          {erroDados}{" "}
          <button type="button" className="chip" onClick={onRecarregar}>
            Tentar de novo
          </button>
        </p>
      ) : !dados ? (
        <p className="form-hint" aria-live="polite" style={{ margin: 0 }}>
          Carregando categorias e contas…
        </p>
      ) : (
        <>
          <div>
            <span className="form-label">Categoria</span>
            <CategoriaPicker
              id={`${idValor}-categoria`}
              categorias={categoriasDoTipo}
              frequentes={dados.frequentes[tipo]}
              selecionada={categoria}
              onSelect={escolherCategoria}
              tipo={tipo}
            />
            {categoria && (
              <p className="form-hint">
                Em <strong>{categoria.nome}</strong>
                {sugerida === categoria.id ? " (como da última vez)" : ""}
              </p>
            )}
          </div>

          {categoria && !receita && (
            <div>
              <span className="form-label">
                {perguntaLugar} <span>(opcional)</span>
              </span>
              <Chips
                rotulo={perguntaLugar}
                comMarca
                opcoes={lugaresOferecidos.map((nome) => ({ id: nome, nome }))}
                valor={livreAtivo ? "" : lugarAtivo}
                onChange={(nome) => escolherLugar(nome)}
              >
                <button
                  type="button"
                  className="chip"
                  aria-pressed={livreAtivo}
                  onClick={() => escolherLugar(lugaresOferecidos.includes(lugarAtivo) ? "" : lugarAtivo, true)}
                >
                  Outro…
                </button>
              </Chips>
              {livreAtivo && (
                <input
                  className="form-control"
                  style={{ marginTop: 6 }}
                  aria-label={perguntaLugar === "Qual app?" ? "Nome do app" : "Nome do local"}
                  placeholder={perguntaLugar === "Qual app?" ? "Ex.: James Delivery" : "Ex.: Padaria do Zé"}
                  value={lugar}
                  onChange={(e) => escolherLugar(e.target.value, true)}
                  maxLength={200}
                  autoComplete="off"
                  autoFocus
                />
              )}
            </div>
          )}

          <div>
            <span className="form-label">{receita ? "Como recebeu" : "Como pagou"}</span>
            <Chips
              rotulo={receita ? "Como recebeu" : "Como pagou"}
              opcoes={formasDoTipo.map((f) => ({ id: f.id, nome: f.nome }))}
              valor={formaId}
              onChange={(id) => {
                setFormaEscolhida(id);
                setErro(null);
              }}
            />
          </div>

          {regra.origem === "cartao" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div>
                <span className="form-label">Cartão</span>
                {cartoesDoEscopo.length > 0 ? (
                  <Chips
                    rotulo="Cartão"
                    comMarca
                    opcoes={cartoesDoEscopo.map((c) => ({ id: c.id, nome: c.nome }))}
                    valor={cartaoId}
                    onChange={(id) => {
                      setCartaoEscolhido(id);
                      setErro(null);
                    }}
                  />
                ) : (
                  semOrigem(
                    respType === "casal" ? "Nenhum cartão serve a um gasto da família." : "Nenhum cartão cadastrado.",
                    "/cartoes",
                    "Cadastrar cartão",
                  )
                )}
              </div>
              {cartao && (
                <div>
                  <span className="form-label">Parcelas</span>
                  <Chips
                    rotulo="Parcelas"
                    opcoes={PARCELAS_RAPIDAS.map((n) => ({ id: String(n), nome: n === 1 ? "À vista" : `${n}x` }))}
                    valor={parcelasLivre ? "" : String(parcelas)}
                    onChange={(id) => {
                      setParcelasLivre(false);
                      setParcelas(Number(id));
                    }}
                  >
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={parcelasLivre}
                      onClick={() => setParcelasLivre(true)}
                    >
                      Outra
                    </button>
                  </Chips>
                  {parcelasLivre && (
                    <input
                      className="form-control"
                      style={{ marginTop: 6, maxWidth: 120 }}
                      inputMode="numeric"
                      aria-label="Número de parcelas (2 a 48)"
                      placeholder="Ex.: 18"
                      value={parcelas > 1 ? String(parcelas) : ""}
                      onChange={(e) => setParcelas(Number(e.target.value.replace(/\D/g, "").slice(0, 2)) || 1)}
                    />
                  )}
                  <p className="form-hint">
                    {previa && previa.length > 0
                      ? `${previa.length}x de ${fmtBRL(previa[0].valor)}: a 1ª na fatura que vence em ${fmtDataBR(previa[0].vencimento)}, a última em ${fmtDataBR(previa[previa.length - 1].vencimento)}.`
                      : previa
                        ? "Valor pequeno demais para tantas parcelas."
                        : fatura
                          ? `Entra na fatura que vence em ${fmtDataBR(fatura)} (a pagar).`
                          : ""}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <>
              {regra.podeAgendar && (
                <div>
                  <span className="form-label">Pagamento</span>
                  <Par rotulo="Pagamento do boleto" a="Já paguei" b="Agendar" emB={agendar} onChange={setAgendar} />
                  {agendar && (
                    <div style={{ marginTop: 8 }}>
                      <label className="form-label" htmlFor={`${idValor}-venc`}>
                        Vence em
                      </label>
                      <input
                        id={`${idValor}-venc`}
                        type="date"
                        className="form-control"
                        style={{ maxWidth: 200 }}
                        value={vencimento}
                        onChange={(e) => setVencimento(e.target.value)}
                      />
                      <p className="form-hint">Fica em A pagar e só sai do saldo quando você marcar como pago.</p>
                    </div>
                  )}
                </div>
              )}
              {regra.podeRepetir && (
                <div>
                  <span className="form-label">Frequência</span>
                  <Par rotulo="Débito automático" a="Só este mês" b="Repete todo mês" emB={repetir} onChange={setRepetir} />
                  {repetir && (
                    <div style={{ marginTop: 8 }}>
                      <label className="form-label" htmlFor={`${idValor}-dia`}>
                        Dia do débito
                      </label>
                      <input
                        id={`${idValor}-dia`}
                        className="form-control"
                        style={{ maxWidth: 100 }}
                        inputMode="numeric"
                        value={dia}
                        onChange={(e) => setDia(e.target.value.replace(/\D/g, "").slice(0, 2))}
                      />
                      <p className="form-hint">
                        {vencimentoDoMes
                          ? `Este mês: ${fmtDataBR(vencimentoDoMes)}, ${statusDaFixa(formaNome, vencimentoDoMes, hoje) === "Pago" ? "já debitado" : "a debitar"}. `
                          : ""}
                        Vira um fixo em Planejamento. Se o valor mudar (luz, água), o mês seguinte entra com o do último
                        para você conferir.
                      </p>
                    </div>
                  )}
                </div>
              )}
              <div>
                <span className="form-label">{receita ? "Entrou em" : agendarAtivo ? "Vai sair de" : "Saiu de"}</span>
                {contasPermitidas.length > 0 ? (
                  <Chips
                    rotulo={receita ? "Conta onde entrou" : "Conta de onde saiu"}
                    comMarca
                    opcoes={contasPermitidas.map((c) => ({ id: c.id, nome: c.nome }))}
                    valor={contaId}
                    onChange={(id) => {
                      setContaEscolhida(id);
                      setErro(null);
                    }}
                  />
                ) : (
                  semOrigem(
                    repetirAtivo && respType === "casal"
                      ? "Fixo da família só sai de conta da família, e não há nenhuma."
                      : "Nenhuma conta cadastrada para este lançamento.",
                    "/conta/contas",
                    "Cadastrar conta",
                  )
                )}
              </div>
            </>
          )}
        </>
      )}

      {/* Receita é sempre de quem lançou (o servidor garante): a escolha é só para gasto. */}
      {receita ? (
        <p className="form-hint" style={{ margin: 0 }}>
          Receita fica só sua.
        </p>
      ) : (
        <Suspense fallback={null}>
          <EscolhaDeEscopo emFamilia={emFamilia} escopo={escopo} setEscopo={trocarEscopo} />
        </Suspense>
      )}

      {projetosSugeridos.length > 0 && (
        <div>
          {projetosSugeridos.length > 1 && <span className="form-label">Faz parte de algum projeto?</span>}
          <Chips
            rotulo="Projeto do período"
            opcoes={projetosSugeridos.map((p) => ({
              id: p.id,
              nome: projetosSugeridos.length === 1 ? `Faz parte de ${p.icone ?? ""} ${p.nome}?` : `${p.icone ?? ""} ${p.nome}`,
            }))}
            valor={projetoId}
            // Tocar de novo desmarca.
            onChange={(id) => setProjetoEscolhido(id === projetoId ? "" : id)}
          />
        </div>
      )}

      {erro && (
        <p className="login-error" role="alert" style={{ margin: 0 }}>
          {erro}
        </p>
      )}

      <Link
        href={hrefDetalhar}
        onClick={() => {
          if (formaId) guardarFormaRecente(formaId);
          onSair();
        }}
        className="card-link"
        style={{ marginTop: 0, alignSelf: "flex-start" }}
      >
        Detalhar: observação, outra fatura, projeto <ChevronRight size={16} aria-hidden />
      </Link>
      <button
        type="submit"
        className="btn-submit"
        disabled={pending || !dados}
        style={{ minHeight: 52, fontSize: 17 }}
      >
        {pending
          ? "Lançando…"
          : `${receita ? "Registrar receita" : agendarAtivo ? "Agendar boleto" : "Lançar gasto"}${valorNum > 0 ? ` ${fmtBRL(valorNum)}` : ""}${parcelasAtivas > 1 && cartao ? ` em ${parcelasAtivas}x` : ""}`}
      </button>
    </form>
  );
}
