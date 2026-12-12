// Listas de rotina e de evento (0039): participantes, nome da cópia e o resumo do cabeçalho. Lógica pura.
import { opcional, texto, numero } from "./form";
import { fmtBRL } from "./format";

export type TipoDeLista = "rotina" | "evento";

export interface Participante {
  membro_id: string | null; // null = pessoa de fora, sem conta no app
  nome: string;
  partes: number; // peso na divisão "por partes"
}

export const MAX_PARTICIPANTES = 50;

// Tipo, data e orçamento do formulário da lista. Só vai para o banco o que foi preenchido (ou "evento"): uma lista
// simples não depende das colunas da 0039.
export function lerDadosDaLista(
  formData: FormData,
): { erro: string } | { campos: { tipo?: TipoDeLista; data_evento?: string; orcamento?: number } } {
  const tipo: TipoDeLista = texto(formData, "tipo") === "evento" ? "evento" : "rotina";
  const data = tipo === "evento" ? opcional(formData, "data_evento") : null;
  if (data && (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data)) || data < "2000-01-01" || data > "2100-12-31")) {
    return { erro: "Data do evento inválida." };
  }
  let orcamento: number | null = null;
  if (texto(formData, "orcamento")) {
    orcamento = Math.round(numero(formData, "orcamento") * 100) / 100;
    if (!(orcamento > 0 && orcamento < 1_000_000)) return { erro: "Orçamento inválido." };
  }
  return {
    campos: {
      ...(tipo === "evento" ? { tipo } : {}),
      ...(data ? { data_evento: data } : {}),
      ...(orcamento !== null ? { orcamento } : {}),
    },
  };
}

export const limparNomeDePessoa = (nome: string): string => nome.trim().replace(/\s+/g, " ").slice(0, 40).trim();

const chaveDoNome = (nome: string) => nome.toLocaleLowerCase("pt-BR");

// Membros marcados e nomes de fora, sem repetir nome (o banco também não deixa). Id que não é da família: null.
export function montarParticipantes(
  idsMarcados: string[],
  nomesDeFora: string[],
  membros: { id: string; nome: string }[],
): Participante[] | null {
  const vistos = new Set<string>();
  const saida: Participante[] = [];
  const incluir = (membro_id: string | null, nome: string) => {
    if (!nome || vistos.has(chaveDoNome(nome))) return;
    vistos.add(chaveDoNome(nome));
    saida.push({ membro_id, nome, partes: 1 });
  };
  for (const id of new Set(idsMarcados)) {
    const m = membros.find((x) => x.id === id);
    if (!m) return null;
    incluir(m.id, limparNomeDePessoa(m.nome) || "Alguém");
  }
  for (const n of nomesDeFora) incluir(null, limparNomeDePessoa(n));
  return saida.slice(0, MAX_PARTICIPANTES);
}

// "Churrasco" → "Churrasco 2"; se já existe, "Churrasco 3". Cabe nos 60 caracteres do banco.
export function nomeDaCopia(nome: string, existentes: string[]): string {
  const usados = new Set(existentes.map(chaveDoNome));
  const base = nome.replace(/ \d+$/, "");
  for (let n = 2; ; n++) {
    const sufixo = ` ${n}`;
    const candidato = base.slice(0, 60 - sufixo.length) + sufixo;
    if (!usados.has(chaveDoNome(candidato))) return candidato;
  }
}

const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

// "2026-12-19" → "sáb 19/12". Meio-dia em UTC: o fuso não muda o dia.
export function diaCurto(data: string): string {
  const d = new Date(`${data}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  return `${DIAS[d.getUTCDay()]} ${data.slice(8, 10)}/${data.slice(5, 7)}`;
}

// Linha sob as listas: "Evento · sáb 19/12 · até R$ 300,00 · 4 pessoas". Lista simples não tem linha.
export function resumoDaLista(
  lista: { tipo?: TipoDeLista | null; data_evento?: string | null; orcamento?: number | null },
  pessoas: number,
): string {
  return [
    lista.tipo === "evento" ? "Evento" : null,
    lista.tipo === "evento" && lista.data_evento ? diaCurto(lista.data_evento) : null,
    lista.orcamento ? `até ${fmtBRL(Number(lista.orcamento))}` : null,
    pessoas > 0 ? `${pessoas} ${pessoas === 1 ? "pessoa" : "pessoas"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
