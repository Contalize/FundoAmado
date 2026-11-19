"use client";

import { useState } from "react";
import { Scale, Shield, BookOpen, Percent } from "lucide-react";
import { moedaParaNumero } from "@/lib/form";
import { fmtBRL } from "@/lib/format";
import {
  regrasDoRegime,
  calcularDivisaoPorRendas,
  sugerirRateioItem,
  type TipoRegimeBens,
} from "@/lib/regime-bens";

interface MembroInfo {
  id: string;
  nome: string;
  rendaPadrao?: number;
}

interface Props {
  membros: MembroInfo[];
}

const REGIMES: TipoRegimeBens[] = [
  "comunhao_parcial",
  "separacao_total",
  "proporcional_renda",
  "comunhao_universal",
  "livre_grupo",
];

export function PainelRegimeBens({ membros }: Props) {
  const [regimeSelecionado, setRegimeSelecionado] = useState<TipoRegimeBens>("comunhao_parcial");
  const [rendas, setRendas] = useState<Record<string, number>>(() => {
    const inicial: Record<string, number> = {};
    membros.forEach((m, idx) => {
      // Valores ilustrativos padrão para guiar a primeira simulação
      inicial[m.id] = idx === 0 ? 7000 : idx === 1 ? 4500 : 3500;
    });
    return inicial;
  });

  const info = regrasDoRegime(regimeSelecionado);

  const listaRendas = membros.map((m) => ({
    membroId: m.id,
    rendaLiquida: rendas[m.id] ?? 0,
  }));

  const divisao = calcularDivisaoPorRendas(listaRendas);

  const atualizarRenda = (membroId: string, valor: number) => {
    setRendas((prev) => ({
      ...prev,
      [membroId]: Math.max(0, valor),
    }));
  };

  return (
    <div>
      {/* Seletor de Regime com Chips */}
      <div className="card">
        <div className="card-title">
          <Scale size={18} aria-hidden />
          Escolha o Modelo de Relacionamento ou Regime de Bens
        </div>
        <p className="list-meta" style={{ marginTop: -4, marginBottom: 14 }}>
          Entenda como as leis civis brasileiras e a psicologia financeira orientam a divisão de despesas e a proteção patrimonial do casal ou grupo.
        </p>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
          {REGIMES.map((tipo) => {
            const r = regrasDoRegime(tipo);
            const ativo = regimeSelecionado === tipo;
            return (
              <button
                key={tipo}
                type="button"
                onClick={() => setRegimeSelecionado(tipo)}
                style={{
                  padding: "8px 14px",
                  borderRadius: 20,
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                  border: ativo ? "2px solid var(--teal)" : "1px solid var(--border-subtle)",
                  background: ativo ? "rgba(13, 148, 136, 0.1)" : "var(--bg-card)",
                  color: ativo ? "var(--teal-dk)" : "var(--ink-2)",
                  transition: "all 0.15s ease",
                }}
              >
                {r.nome.split("(")[0].trim()}
              </button>
            );
          })}
        </div>

        {/* Detalhes do Regime Ativo */}
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            background: "var(--bg-card)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div style={{ fontSize: 16, fontWeight: 700, color: "var(--ink-1)", marginBottom: 6 }}>
            {info.nome}
          </div>
          <p style={{ fontSize: 13.5, lineHeight: 1.5, color: "var(--ink-2)", marginBottom: 12 }}>
            {info.resumo}
          </p>

          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              fontSize: 12,
              color: "var(--teal-dk)",
              background: "rgba(13, 148, 136, 0.08)",
              padding: "10px 12px",
              borderRadius: 6,
            }}
          >
            <BookOpen size={16} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden />
            <div>
              <strong>Base Jurídica &amp; Doutrina:</strong> {info.baseJuridica}
            </div>
          </div>
        </div>
      </div>

      {/* Regras Práticas de Rateio para o Dia a Dia */}
      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-title">
          <Shield size={18} aria-hidden />
          Como Categorizar no FundoAmado sob este Regime
        </div>
        <p className="list-meta" style={{ marginTop: -4, marginBottom: 14 }}>
          Recomendação de visibilidade e rateio para manter transparência e evitar atritos:
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          <div style={{ padding: 12, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink-1)" }}>Moradia &amp; Mercado</div>
            <div style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 4 }}>
              Aluguel, condomínio, luz, internet e alimentação comum.
            </div>
            <div style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: "var(--casal)" }}>
              Rateio Casal ({sugerirRateioItem(regimeSelecionado, "moradia") === "casal" ? "Compartilhado" : "Individual"})
            </div>
          </div>

          <div style={{ padding: 12, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink-1)" }}>Lazer Pessoal &amp; Hobbies</div>
            <div style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 4 }}>
              Roupas, salão, eletrônicos particulares e jantares individuais.
            </div>
            <div style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: "var(--ink-3)" }}>
              Privado / Individual ({sugerirRateioItem(regimeSelecionado, "pessoal") === "casal" ? "Compartilhado" : "Privado"})
            </div>
          </div>

          <div style={{ padding: 12, borderRadius: 8, background: "var(--bg-card)", border: "1px solid var(--border-subtle)" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: "var(--ink-1)" }}>Patrimônio &amp; Investimentos</div>
            <div style={{ fontSize: 12, color: "var(--ink-2)", marginTop: 4 }}>
              Imóveis, veículos, reformas e investimentos de longo prazo.
            </div>
            <div style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: "var(--teal-dk)" }}>
              {sugerirRateioItem(regimeSelecionado, "patrimonio") === "casal"
                ? "Patrimônio Comum (50/50)"
                : "Patrimônio Exclusivo"}
            </div>
          </div>
        </div>
      </div>

      {/* Simulador de Rateio por Renda Líquida */}
      <div className="card" style={{ marginTop: 14 }}>
        <div className="card-title">
          <Percent size={18} aria-hidden />
          Simulador de Divisão Proporcional por Renda
        </div>
        <p className="list-meta" style={{ marginTop: -4, marginBottom: 14 }}>
          Informe a renda líquida de cada pessoa para calcular a proporção salarial equitativa das contas da casa (soma preservada em exatos 100,00%).
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
          {membros.map((m) => {
            const renda = rendas[m.id] ?? 0;
            const pct = divisao.partes[m.id] ?? 0;
            return (
              <div
                key={m.id}
                style={{
                  padding: 14,
                  borderRadius: 8,
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-card)",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 14, color: "var(--ink-1)", marginBottom: 8 }}>
                  {m.nome}
                </div>
                <div className="form-group" style={{ marginBottom: 10 }}>
                  <label className="form-label" htmlFor={`renda-${m.id}`}>
                    Renda Líquida Mensal (R$)
                  </label>
                  <input
                    id={`renda-${m.id}`}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0,00"
                    className="form-control"
                    defaultValue={renda || ""}
                    onChange={(e) => atualizarRenda(m.id, moedaParaNumero(e.target.value) || 0)}
                  />
                </div>
                <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 8 }}>
                  <span style={{ fontSize: 12, color: "var(--ink-3)" }}>Parcela sugerida no rateio:</span>
                  <div style={{ fontSize: 20, fontWeight: 800, color: "var(--teal-dk)", marginTop: 2 }}>
                    {pct.toFixed(2)}%
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 16,
            padding: 12,
            borderRadius: 8,
            background: "rgba(13, 148, 136, 0.06)",
            border: "1px solid rgba(13, 148, 136, 0.2)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ fontSize: 13, color: "var(--teal-dk)", fontWeight: 600 }}>
            Soma das proporções: {divisao.somaPartes}% (equidade garantida)
          </div>
          <div style={{ fontSize: 12, color: "var(--ink-3)" }}>
            Renda Familiar Total: {fmtBRL(Object.values(rendas).reduce((a, b) => a + b, 0))}
          </div>
        </div>
      </div>
    </div>
  );
}
