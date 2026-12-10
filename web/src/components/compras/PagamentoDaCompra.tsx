"use client";

import { useState } from "react";
import type { DadosParaLancar } from "@/app/(app)/lancamentos/rapido-actions";
import { vencimentoDaCompra } from "@/lib/cartoes";
import { contaServeResp } from "@/lib/contas";
import { fmtDataBR } from "@/lib/format";
import { contaSugerida, contasQueServem, regraDaForma } from "@/lib/lancamento-rapido";
import { normalizarDescricao } from "@/lib/lancamentos";
import { hojeSP } from "@/lib/periodo";
import type { ResponsavelTipo } from "@/lib/supabase/types";

// Forma de pagamento e de onde sai o dinheiro (conta ou cartão) no fechamento e no cupom, com as mesmas regras do "+".
// Já vem marcado o que a pessoa usou da última vez; quem confere de novo é o servidor (origemDoDinheiro).
export function usePagamento(dados: DadosParaLancar | null, respType: ResponsavelTipo) {
  const [formaEscolhida, setForma] = useState("");
  const [contaEscolhida, setConta] = useState("");
  const [cartaoEscolhido, setCartao] = useState("");

  const formas = dados?.formas ?? [];
  const comNome = (trecho: string) => formas.find((f) => normalizarDescricao(f.nome).includes(trecho))?.id;
  const formaId = formaEscolhida || comNome("pix") || comNome("debito") || comNome("credito") || formas[0]?.id || "";
  const formaNome = formas.find((f) => f.id === formaId)?.nome;
  const noCartao = regraDaForma(formaNome, "Despesa").origem === "cartao";

  const contas = contasQueServem(dados?.contas ?? [], respType, false);
  const cartoes = (dados?.cartoes ?? []).filter((c) => contaServeResp(c, respType));
  const contaId = noCartao
    ? ""
    : contas.some((c) => c.id === contaEscolhida)
      ? contaEscolhida
      : contaSugerida({ contas, formaId, formaNome, porForma: dados?.contaPorForma ?? {} });
  const cartaoId = noCartao
    ? ([cartaoEscolhido, dados?.cartaoRecente, cartoes.length === 1 ? cartoes[0].id : ""].find(
        (id) => id && cartoes.some((c) => c.id === id),
      ) ?? "")
    : "";

  return {
    formas,
    formaId,
    setForma,
    noCartao,
    contas,
    contaId,
    setConta,
    cartoes,
    cartaoId,
    setCartao,
    falta: !formaId
      ? "Cadastre uma forma de pagamento."
      : noCartao
        ? cartoes.length > 0 && !cartaoId
          ? "Escolha o cartão."
          : null
        : contas.length > 0 && !contaId
          ? "Escolha a conta de onde saiu."
          : null,
    preencher(fd: FormData) {
      fd.set("formaPagamentoId", formaId);
      if (contaId) fd.set("contaId", contaId);
      if (cartaoId) fd.set("cartaoId", cartaoId);
    },
  };
}

function Chips({
  rotulo,
  opcoes,
  valor,
  onChange,
}: {
  rotulo: string;
  opcoes: { id: string; nome: string }[];
  valor: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="form-group">
      <span className="form-label">{rotulo}</span>
      <div className="chips" role="group" aria-label={rotulo}>
        {opcoes.map((o) => (
          <button key={o.id} type="button" className="chip" aria-pressed={valor === o.id} onClick={() => onChange(o.id)}>
            {o.nome}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CamposPagamento({ p }: { p: ReturnType<typeof usePagamento> }) {
  const cartao = p.cartoes.find((c) => c.id === p.cartaoId);
  return (
    <>
      <Chips rotulo="Forma de pagamento" opcoes={p.formas} valor={p.formaId} onChange={p.setForma} />
      {p.noCartao && p.cartoes.length > 0 && (
        <Chips rotulo="Qual cartão?" opcoes={p.cartoes} valor={p.cartaoId} onChange={p.setCartao} />
      )}
      {cartao && (
        <p className="form-hint">
          Entra na fatura que vence {fmtDataBR(vencimentoDaCompra(hojeSP(), cartao.dia_fechamento, cartao.dia_vencimento))}.
        </p>
      )}
      {!p.noCartao && p.contas.length > 0 && (
        <Chips rotulo="De qual conta saiu?" opcoes={p.contas} valor={p.contaId} onChange={p.setConta} />
      )}
    </>
  );
}
