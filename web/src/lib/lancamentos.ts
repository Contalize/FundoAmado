import type { ResponsavelTipo, StatusPagamento, TipoLancamento } from "@/lib/supabase/types";

// Port de Código.gs:356-360 (calcularRateio_) — divide um valor entre os
// dois membros do household. splitPctPrimeiro é a % atribuída ao membro
// mais antigo do household (household.members[0]).
export function calcularRateio(valor: number, splitPctPrimeiro: number) {
  const valorPrimeiro = Number(((valor * splitPctPrimeiro) / 100).toFixed(2));
  const valorSegundo = Number((valor - valorPrimeiro).toFixed(2));
  return { valorPrimeiro, valorSegundo };
}

export interface ParcelaCalculada {
  data: string; // YYYY-MM-DD — competência da parcela
  dataPagamento: string; // YYYY-MM-DD
  valor: number;
  parcelaNum: number;
  parcelaTotal: number;
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Port de Código.gs:1870-1931 (bloco de parcelamento do saveLancamento).
// Cada parcela cai no mês seguinte ao anterior (1ª fatura = mês da compra
// + 1); a última parcela absorve o arredondamento pra fechar o total.
export function gerarParcelas(
  valorTotal: number,
  parcelas: number,
  dataCompra: Date,
  dataPagamentoBase?: Date,
): ParcelaCalculada[] {
  const n = Math.max(1, Math.min(48, Math.floor(parcelas)));
  const vlrParcela = Number((valorTotal / n).toFixed(2));
  const dtPagBase =
    dataPagamentoBase ?? new Date(dataCompra.getFullYear(), dataCompra.getMonth() + 1, 20);

  const out: ParcelaCalculada[] = [];
  for (let i = 0; i < n; i++) {
    const valor = i < n - 1 ? vlrParcela : Number((valorTotal - vlrParcela * (n - 1)).toFixed(2));

    const instDate = new Date(dataCompra.getFullYear(), dataCompra.getMonth() + 1 + i, 1);

    // Vencimento avança i meses a partir da base, usando o último dia do
    // mês de destino quando a base cai num dia que não existe lá (ex.:
    // dia 31 → fevereiro) — senão o Date() do JS transborda pro mês
    // seguinte e erra o vencimento mostrado.
    const dtPagAno = dtPagBase.getFullYear();
    const dtPagMesIdx = dtPagBase.getMonth() + i;
    const ultimoDiaMesDestino = new Date(dtPagAno, dtPagMesIdx + 1, 0).getDate();
    const dtPagInst = new Date(
      dtPagAno,
      dtPagMesIdx,
      Math.min(dtPagBase.getDate(), ultimoDiaMesDestino),
    );

    out.push({
      data: toIsoDate(instDate),
      dataPagamento: toIsoDate(dtPagInst),
      valor,
      parcelaNum: i + 1,
      parcelaTotal: n,
    });
  }
  return out;
}

export interface LancamentoFormInput {
  data: string;
  descricao: string;
  categoriaId: string;
  formaPagamentoId: string;
  tipo: TipoLancamento;
  respType: ResponsavelTipo;
  respMemberId: string | null;
  splitPct: number | null;
  valor: number;
  conta: string;
  obs: string;
  fornecedor: string;
  dataPagamento: string;
  statusPagamento: StatusPagamento;
  parcelas: number;
}

// Port simplificado de normalizeLancamentoInput_ (Código.gs:420-475):
// mesma ideia (validar antes de gravar), sem a parte de "existing" (aqui
// o form já manda o objeto completo tanto pra criar quanto pra editar).
export function validarLancamento(input: Partial<LancamentoFormInput>): string | null {
  if (!input.data) return "Informe a data.";
  if (!input.descricao?.trim()) return "Informe a descrição.";
  if (!input.categoriaId) return "Selecione uma categoria.";
  if (!input.formaPagamentoId) return "Selecione a forma de pagamento.";
  if (!input.valor || input.valor <= 0) return "Informe um valor maior que zero.";
  if (input.respType === "member" && !input.respMemberId) return "Selecione quem pagou.";
  if (input.respType === "casal" && (input.splitPct === null || input.splitPct === undefined)) {
    return "Informe a divisão entre o casal.";
  }
  return null;
}
