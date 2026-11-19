"use client";

import { useState } from "react";
import { Plane, DollarSign, TrendingDown } from "lucide-react";
import { moedaParaNumero } from "@/lib/form";
import { fmtBRL } from "@/lib/format";
import {
  compararModalidadesCambio,
  consolidarOrcamentoViagem,
} from "@/lib/viagem";

interface Props {
  orcamentoTotalPadrao?: number;
}

export function PainelSimuladorViagem({ orcamentoTotalPadrao = 15000 }: Props) {
  const [dias, setDias] = useState<number>(10);
  const [viajantes, setViajantes] = useState<number>(2);
  const [moeda, setMoeda] = useState<"USD" | "EUR" | "GBP">("USD");
  const [taxaComercial, setTaxaComercial] = useState<number>(5.5);
  const [gastoEstimadoMoeda, setGastoEstimadoMoeda] = useState<number>(2000);

  // Estimativa básica distribuída por categoria com base no orçamento total padrão
  const orcamentoTotal = orcamentoTotalPadrao || 15000;
  const resumo = consolidarOrcamentoViagem(
    [
      { categoria: "passagens", descricao: "Passagens aéreas", valorReais: Math.round(orcamentoTotal * 0.38), compartilhado: false },
      { categoria: "hospedagem", descricao: "Hotel / Airbnb", valorReais: Math.round(orcamentoTotal * 0.3), compartilhado: true },
      { categoria: "alimentacao", descricao: "Alimentação & Restaurantes", valorReais: Math.round(orcamentoTotal * 0.16), compartilhado: true },
      { categoria: "passeios", descricao: "Atrações e Ingressos", valorReais: Math.round(orcamentoTotal * 0.08), compartilhado: true },
      { categoria: "seguro_saude", descricao: "Seguro Viagem Obrigatório", valorReais: Math.round(orcamentoTotal * 0.03), compartilhado: false },
      { categoria: "reserva_contingencia", descricao: "Reserva de Emergência (10%)", valorReais: Math.round(orcamentoTotal * 0.05), compartilhado: true },
    ],
    dias,
    viajantes,
  );

  const cambioComparado = compararModalidadesCambio(gastoEstimadoMoeda, taxaComercial);
  const cartao = cambioComparado.resultados.find((r) => r.modalidade === "cartao_credito_tradicional")!;
  const global = cambioComparado.resultados.find((r) => r.modalidade === "conta_global_debito")!;
  const especie = cambioComparado.resultados.find((r) => r.modalidade === "dinheiro_especie")!;

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="card-title">
        <Plane size={18} aria-hidden />
        Simulador de Viagem, Câmbio &amp; Lua de Mel
      </div>
      <p className="list-meta" style={{ marginTop: -4, marginBottom: 16 }}>
        Planeje as diárias por viajante, calcule a reserva de segurança de 10% e compare a economia de usar Conta Global vs. Cartão Tradicional no exterior.
      </p>

      {/* Parâmetros da Viagem */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
        <div className="form-group">
          <label className="form-label" htmlFor="sim-dias-viagem">
            Duração da viagem (dias)
          </label>
          <input
            id="sim-dias-viagem"
            type="number"
            min={1}
            max={365}
            className="form-control"
            value={dias || ""}
            onChange={(e) => setDias(Math.max(1, Number(e.target.value)))}
          />
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="sim-viajantes">
            Número de viajantes
          </label>
          <input
            id="sim-viajantes"
            type="number"
            min={1}
            max={20}
            className="form-control"
            value={viajantes || ""}
            onChange={(e) => setViajantes(Math.max(1, Number(e.target.value)))}
          />
        </div>
      </div>

      {/* Indicadores de Diária e Rateio */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 12,
          marginTop: 16,
          marginBottom: 20,
        }}
      >
        <div style={{ padding: 12, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
          <div style={{ fontSize: 12, color: "var(--ink-3)", fontWeight: 600 }}>Custo por viajante</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "var(--ink-1)", marginTop: 4 }}>
            {fmtBRL(resumo.custoMedioPorPessoa)}
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>{viajantes} {viajantes === 1 ? "pessoa" : "pessoas"}</div>
        </div>

        <div style={{ padding: 12, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
          <div style={{ fontSize: 12, color: "var(--ink-3)", fontWeight: 600 }}>Diária média total</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "var(--ink-1)", marginTop: 4 }}>
            {fmtBRL(resumo.custoMedioPorDia)}
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>para o grupo / dia</div>
        </div>

        <div style={{ padding: 12, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
          <div style={{ fontSize: 12, color: "var(--ink-3)", fontWeight: 600 }}>Diária por pessoa</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "var(--casal)", marginTop: 4 }}>
            {fmtBRL(resumo.custoPorPessoaPorDia)}
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>por dia / viajante</div>
        </div>

        <div style={{ padding: 12, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
          <div style={{ fontSize: 12, color: "var(--ink-3)", fontWeight: 600 }}>Reserva de imprevistos (10%)</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "var(--amber)", marginTop: 4 }}>
            {fmtBRL(resumo.reservaSugerida10Pct)}
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>contingência recomendada</div>
        </div>
      </div>

      {/* Simulador de Câmbio & Economia de Impostos */}
      <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
          <DollarSign size={18} color="var(--teal)" aria-hidden />
          Simulador de Câmbio Internacional &amp; IOF
        </div>
        <p className="list-meta" style={{ marginTop: 2, marginBottom: 12 }}>
          Compare gastos no exterior: a conta global (Nomad/Wise) aplica IOF de 1,1% vs. 4,38% do cartão nacional tradicional.
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
          <div className="form-group">
            <label className="form-label" htmlFor="sim-moeda">Moeda</label>
            <select
              id="sim-moeda"
              className="form-control"
              value={moeda}
              onChange={(e) => {
                const m = e.target.value as "USD" | "EUR" | "GBP";
                setMoeda(m);
                if (m === "USD") setTaxaComercial(5.5);
                else if (m === "EUR") setTaxaComercial(5.9);
                else if (m === "GBP") setTaxaComercial(6.9);
              }}
            >
              <option value="USD">Dólar americano (USD)</option>
              <option value="EUR">Euro (EUR)</option>
              <option value="GBP">Libra Esterlina (GBP)</option>
            </select>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="sim-gasto-moeda">
              Gasto previsto ({moeda})
            </label>
            <input
              id="sim-gasto-moeda"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="0"
              className="form-control"
              value={gastoEstimadoMoeda || ""}
              onChange={(e) => setGastoEstimadoMoeda(Math.max(0, moedaParaNumero(e.target.value) || 0))}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="sim-taxa-comercial">
              Cotação comercial (R$)
            </label>
            <input
              id="sim-taxa-comercial"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              className="form-control"
              defaultValue={String(taxaComercial).replace(".", ",")}
              onChange={(e) => setTaxaComercial(Math.max(0.01, moedaParaNumero(e.target.value) || 0))}
            />
          </div>
        </div>

        {/* Destaque da Economia */}
        {cambioComparado.economiaVsCartaoCredito > 0 && (
          <div
            style={{
              marginTop: 14,
              padding: 12,
              borderRadius: 8,
              background: "rgba(16, 185, 129, 0.08)",
              border: "1px solid rgba(16, 185, 129, 0.25)",
              display: "flex",
              alignItems: "center",
              gap: 12,
            }}
          >
            <TrendingDown size={24} color="#10b981" aria-hidden />
            <div>
              <div style={{ fontWeight: 700, fontSize: 14, color: "#065f46" }}>
                Economia estimada: {fmtBRL(cambioComparado.economiaVsCartaoCredito)} ({cambioComparado.pctEconomia}%)
              </div>
              <div style={{ fontSize: 12, color: "#047857" }}>
                Usando Conta Global / Cartão Internacional em vez do cartão de crédito tradicional de banco brasileiro.
              </div>
            </div>
          </div>
        )}

        {/* Cards comparativos de modalidades */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 12,
            marginTop: 14,
          }}
        >
          {/* Conta Global */}
          <div
            style={{
              padding: 14,
              borderRadius: 8,
              border: "2px solid var(--teal)",
              background: "var(--bg-card)",
              position: "relative",
            }}
          >
            <div
              style={{
                position: "absolute",
                top: -10,
                right: 12,
                background: "var(--teal-dk)",
                color: "#fff",
                fontSize: 12,
                fontWeight: 700,
                padding: "2px 8px",
                borderRadius: 12,
              }}
            >
              RECOMENDADO
            </div>
            <div style={{ fontWeight: 700, fontSize: 13, color: "var(--teal-dk)" }}>
              Conta Global / Débito (Wise, Nomad)
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>
              {fmtBRL(global.totalReais)}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
              Taxa efetiva: R$ {global.taxaEfetiva.toFixed(2)} por {moeda}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 6 }}>
              IOF: {global.iofPct}% ({fmtBRL(global.valorIofReais)}) | Spread: {global.spreadPct}%
            </div>
          </div>

          {/* Cartão de Crédito Tradicional */}
          <div
            style={{
              padding: 14,
              borderRadius: 8,
              border: "1px solid var(--border-subtle)",
              background: "var(--bg-card)",
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 13, color: "var(--ink-2)" }}>
              Cartão de Crédito Tradicional
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 6, color: "var(--amber)" }}>
              {fmtBRL(cartao.totalReais)}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
              Taxa efetiva: R$ {cartao.taxaEfetiva.toFixed(2)} por {moeda}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 6 }}>
              IOF: {cartao.iofPct}% ({fmtBRL(cartao.valorIofReais)}) | Spread: {cartao.spreadPct}%
            </div>
          </div>

          {/* Dinheiro em Espécie */}
          <div
            style={{
              padding: 14,
              borderRadius: 8,
              border: "1px solid var(--border-subtle)",
              background: "var(--bg-card)",
            }}
          >
            <div style={{ fontWeight: 700, fontSize: 13, color: "var(--ink-2)" }}>
              Papel Moeda em Espécie
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 6 }}>
              {fmtBRL(especie.totalReais)}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-3)", marginTop: 2 }}>
              Taxa efetiva: R$ {especie.taxaEfetiva.toFixed(2)} por {moeda}
            </div>
            <div style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 6 }}>
              IOF: {especie.iofPct}% ({fmtBRL(especie.valorIofReais)}) | Spread: {especie.spreadPct}%
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
