"use client";

import { useState } from "react";
import { Building2, AlertTriangle, FileText, Check } from "lucide-react";
import { moedaParaNumero } from "@/lib/form";
import { fmtBRL } from "@/lib/format";
import { simularCenarioCompletoImovel } from "@/lib/imovel";

interface Props {
  orcamentoTotalPadrao?: number;
}

export function PainelSimuladorImovel({ orcamentoTotalPadrao = 400000 }: Props) {
  const [valorImovel, setValorImovel] = useState<number>(orcamentoTotalPadrao || 400000);
  const [entrada, setEntrada] = useState<number>(Math.round(valorImovel * 0.2));
  const [prazoMeses, setPrazoMeses] = useState<number>(360);
  const [taxaJuros, setTaxaJuros] = useState<number>(10.5);
  const [rendaFamiliar, setRendaFamiliar] = useState<number>(12000);
  const [primeiroImovel, setPrimeiroImovel] = useState<boolean>(true);
  const [sistemaAmortizacao, setSistemaAmortizacao] = useState<"sac" | "price">("sac");

  const cenario = simularCenarioCompletoImovel({
    valorImovel,
    entradaPlanejada: entrada,
    prazoMeses,
    taxaJurosAnualPct: taxaJuros,
    rendaFamiliar,
    primeiroImovelDesconto50: primeiroImovel,
    reservaMudancaPct: 2.0,
  });

  const analiseAtiva =
    sistemaAmortizacao === "sac" ? cenario.comprometimentoSac : cenario.comprometimentoPrice;

  const economiaSacVsPrice = cenario.financiamento.price.totalJuros - cenario.financiamento.sac.totalJuros;

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="card-title">
        <Building2 size={18} aria-hidden />
        Simulador de compra de imóvel e financiamento
      </div>
      <p className="list-meta" style={{ marginTop: -4, marginBottom: 16 }}>
        Planeje o valor da entrada real (incluindo ITBI e cartório) e compare parcelas SAC vs. PRICE com o teto prudencial bancário de 30% da renda.
      </p>

      {/* Formulário Interativo em Linha com Chips */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
        <div className="form-group">
          <label className="form-label" htmlFor="sim-valor-imovel">
            Valor do imóvel (R$)
          </label>
          <input
            id="sim-valor-imovel"
            type="text"
            autoComplete="off"
            placeholder="0"
            className="form-control"
            value={valorImovel || ""}
            onChange={(e) => {
              const v = Math.max(0, moedaParaNumero(e.target.value) || 0);
              setValorImovel(v);
              if (entrada > v) setEntrada(Math.round(v * 0.2));
            }}
            inputMode="numeric"
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="sim-entrada">
            Entrada planejada (R$) · {valorImovel > 0 ? `${Math.round((entrada / valorImovel) * 100)}%` : ""}
          </label>
          <input
            id="sim-entrada"
            type="text"
            autoComplete="off"
            placeholder="0"
            className="form-control"
            value={entrada || ""}
            onChange={(e) => setEntrada(Math.max(0, moedaParaNumero(e.target.value) || 0))}
            inputMode="numeric"
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="sim-renda">
            Renda bruta familiar (R$)
          </label>
          <input
            id="sim-renda"
            type="text"
            autoComplete="off"
            placeholder="0"
            className="form-control"
            value={rendaFamiliar || ""}
            onChange={(e) => setRendaFamiliar(Math.max(0, moedaParaNumero(e.target.value) || 0))}
            inputMode="numeric"
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="sim-taxa">
            Taxa de juros anual (% a.a.)
          </label>
          <input
            id="sim-taxa"
            type="number"
            className="form-control"
            value={taxaJuros || ""}
            onChange={(e) => setTaxaJuros(Math.max(0, Number(e.target.value)))}
            min={1}
            max={25}
            step={0.1}
            inputMode="decimal"
          />
        </div>
      </div>

      {/* Prazo e Desconto de 1º Imóvel */}
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", margin: "10px 0" }}>
        <div>
          <span className="form-label">Prazo do financiamento</span>
          <div className="chips" role="group" aria-label="Prazo em anos">
            {[
              { m: 120, label: "10 anos (120 m)" },
              { m: 240, label: "20 anos (240 m)" },
              { m: 360, label: "30 anos (360 m)" },
              { m: 420, label: "35 anos (420 m)" },
            ].map((p) => (
              <button
                key={p.m}
                type="button"
                className="chip"
                aria-pressed={prazoMeses === p.m}
                onClick={() => setPrazoMeses(p.m)}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ marginTop: 4 }}>
          <span className="form-label">Benefício legal (Lei 6.015/73)</span>
          <label className="chip" style={{ cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={primeiroImovel}
              onChange={(e) => setPrimeiroImovel(e.target.checked)}
              style={{ marginRight: 6 }}
            />
            <span>1º imóvel financiado (50% desc. cartório)</span>
          </label>
        </div>
      </div>

      {/* KPIs de Desembolso Inicial Real e Financiamento */}
      <div className="kpi-grid" style={{ margin: "14px 0" }}>
        <div className="kpi">
          <div className="kpi-label">Entrada Real Necessária</div>
          <div className="kpi-val" style={{ color: "var(--teal-dk)" }}>
            {fmtBRL(cenario.desembolsoInicialTotal)}
          </div>
          <div className="kpi-sub">
            {fmtBRL(cenario.entradaPlanejada)} entrada + {fmtBRL(cenario.documentacao.totalDocumentacao)} docs
          </div>
        </div>

        <div className="kpi">
          <div className="kpi-label">Valor a Financiar</div>
          <div className="kpi-val">{fmtBRL(cenario.valorFinanciado)}</div>
          <div className="kpi-sub">
            {valorImovel > 0 ? `${Math.round((cenario.valorFinanciado / valorImovel) * 100)}% do imóvel` : "—"}
          </div>
        </div>

        <div className={`kpi ${analiseAtiva.aprovadoBancario ? "" : "amber"}`}>
          <div className="kpi-label">Comprometimento de Renda</div>
          <div className="kpi-val">{analiseAtiva.pctComprometimento}%</div>
          <div className="kpi-sub">
            {analiseAtiva.aprovadoBancario ? (
              <span style={{ color: "var(--casal)" }}>
                <Check size={12} style={{ display: "inline", verticalAlign: "-1px" }} aria-hidden /> Aprovável (≤ 30%)
              </span>
            ) : (
              <span style={{ color: "var(--red)" }}>
                <AlertTriangle size={12} style={{ display: "inline", verticalAlign: "-1px" }} aria-hidden /> Acima do teto de 30%
              </span>
            )}
          </div>
        </div>

        <div className="kpi">
          <div className="kpi-label">Economia no SAC</div>
          <div className="kpi-val" style={{ color: "var(--casal)" }}>
            {economiaSacVsPrice > 0 ? fmtBRL(economiaSacVsPrice) : "—"}
          </div>
          <div className="kpi-sub">Menos juros totais que na PRICE</div>
        </div>
      </div>

      {/* Detalhamento dos Custos Ocultos de Documentação */}
      <div
        style={{
          background: "var(--card-sub)",
          borderRadius: 8,
          padding: "10px 12px",
          marginBottom: 14,
          fontSize: 13,
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 6, display: "flex", alignItems: "center", gap: 6 }}>
          <FileText size={15} aria-hidden />
          Custos de Escritura, ITBI e Cartório: {fmtBRL(cenario.documentacao.totalDocumentacao)}
        </div>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", color: "var(--ink-2)" }}>
          <span>
            <strong>ITBI (3%):</strong> {fmtBRL(cenario.documentacao.itbi)}
          </span>
          <span>
            <strong>Escritura e registro:</strong> {fmtBRL(cenario.documentacao.escrituraRegistro)}
            {cenario.documentacao.descontoPrimeiroImovel > 0 && (
              <em style={{ color: "var(--casal)", marginLeft: 4 }}>
                (economizou {fmtBRL(cenario.documentacao.descontoPrimeiroImovel)})
              </em>
            )}
          </span>
          <span>
            <strong>Avaliação do banco:</strong> {fmtBRL(cenario.documentacao.taxaAvaliacao)}
          </span>
          <span>
            <strong>Reserva para a mudança (2%):</strong> {fmtBRL(cenario.documentacao.reservaMudanca)}
          </span>
        </div>
      </div>

      {/* Seletor SAC vs. PRICE */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 14 }}>
          Sistema de Amortização
        </div>
        <div className="chips" role="group" aria-label="Amortização">
          <button
            type="button"
            className="chip"
            aria-pressed={sistemaAmortizacao === "sac"}
            onClick={() => setSistemaAmortizacao("sac")}
          >
            SAC (Parcelas decrescentes)
          </button>
          <button
            type="button"
            className="chip"
            aria-pressed={sistemaAmortizacao === "price"}
            onClick={() => setSistemaAmortizacao("price")}
          >
            PRICE (Parcelas fixas)
          </button>
        </div>
      </div>

      {/* Comparativo das Parcelas */}
      {sistemaAmortizacao === "sac" ? (
        <div className="list-row" style={{ padding: "8px 0" }}>
          <div className="list-main">
            <div className="list-title">
              1ª parcela: {fmtBRL(cenario.financiamento.sac.primeiraParcela)} ➔ Última: {fmtBRL(cenario.financiamento.sac.ultimaParcela)}
            </div>
            <div className="list-meta">
              Amortização mensal: {fmtBRL(cenario.financiamento.sac.amortizacaoMensal)} · Total de juros: {fmtBRL(cenario.financiamento.sac.totalJuros)}
            </div>
          </div>
          <span className="list-amount" style={{ color: "var(--ink)" }}>
            Total: {fmtBRL(cenario.financiamento.sac.totalPago)}
          </span>
        </div>
      ) : (
        <div className="list-row" style={{ padding: "8px 0" }}>
          <div className="list-main">
            <div className="list-title">
              Parcela fixa: {fmtBRL(cenario.financiamento.price.parcelaFixa)} / mês
            </div>
            <div className="list-meta">
              Total de juros pago: {fmtBRL(cenario.financiamento.price.totalJuros)} (gera {fmtBRL(economiaSacVsPrice)} a mais de juros que no SAC)
            </div>
          </div>
          <span className="list-amount" style={{ color: "var(--ink)" }}>
            Total: {fmtBRL(cenario.financiamento.price.totalPago)}
          </span>
        </div>
      )}

      {analiseAtiva.alerta && (
        <p className="login-error" role="alert" style={{ marginTop: 10 }}>
          {analiseAtiva.alerta}
        </p>
      )}
    </div>
  );
}
