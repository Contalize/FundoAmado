import { repartir, sugerirAcertosGrupo } from "@/lib/divisao";
import { fmtBRL } from "@/lib/format";

// Divide um total em partes iguais, em centavos inteiros: as partes somam exatamente o total. O centavo que sobra
// vai, um para cada, às primeiras pessoas (R$ 100,00 por 3 = 33,34 + 33,33 + 33,33). Total inválido ou ninguém: [].
export function dividirIgual(total: number, pessoas: number): number[] {
  if (!Number.isFinite(total) || total <= 0 || !Number.isInteger(pessoas) || pessoas <= 0) return [];
  const centavos = Math.round(total * 100);
  const base = Math.floor(centavos / pessoas);
  const resto = centavos - base * pessoas;
  return Array.from({ length: pessoas }, (_, i) => (base + (i < resto ? 1 : 0)) / 100);
}

export interface Parte {
  nome: string;
  valor: number;
}

const cent = (reais: number) => Math.round(reais * 100);
const totalValido = (total: number) => Number.isFinite(total) && total > 0;

// Por partes (um casal que conta como dois = 2): proporção dos pesos, fechando nos centavos.
export function dividirPorPesos(total: number, pesos: number[]): number[] {
  if (!totalValido(total) || pesos.length === 0 || pesos.some((p) => !Number.isInteger(p) || p < 0)) return [];
  if (pesos.every((p) => p === 0)) return [];
  return repartir(cent(total), pesos).map((c) => c / 100);
}

export interface ItemDaDivisao {
  total: number; // quantidade × preço daquele item
  quem: number[]; // posições de quem consumiu; vazio = todos
}

// Por item: cada item é repartido entre quem o consumiu; o valor pago (com desconto, taxa ou peso diferente) segue a
// proporção disso. Sem itens, ou com item sem preço, não há proporção: [].
export function dividirPorItem(total: number, pessoas: number, itens: ItemDaDivisao[]): number[] {
  if (!totalValido(total) || !Number.isInteger(pessoas) || pessoas <= 0 || itens.length === 0) return [];
  if (itens.some((i) => !totalValido(i.total))) return [];
  const todos = Array.from({ length: pessoas }, (_, i) => i);
  const consumo = todos.map(() => 0);
  for (const item of itens) {
    const validos = [...new Set(item.quem)].filter((i) => i >= 0 && i < pessoas);
    const quem = validos.length ? validos : todos;
    repartir(
      cent(item.total),
      quem.map(() => 1),
    ).forEach((c, k) => {
      consumo[quem[k]] += c;
    });
  }
  return repartir(cent(total), consumo).map((c) => c / 100);
}

export interface Transferencia {
  de: number;
  para: number;
  valor: number;
}

// Quem passa quanto para quem, no menor número de transferências: saldo = pagou − a parte.
export function quemDeveAQuem(devido: number[], pago: number[]): Transferencia[] {
  const ids = devido.map((_, i) => ({ id: String(i) }));
  const saldo = Object.fromEntries(devido.map((d, i) => [String(i), (cent(pago[i] ?? 0) - cent(d)) / 100]));
  return sugerirAcertosGrupo(ids, saldo).map((a) => ({ de: Number(a.de), para: Number(a.para), valor: a.valor }));
}

// Texto para mandar no grupo (WhatsApp, etc.): o total, a parte de cada um, quem passa para quem e o Pix.
export function textoDaDivisao(
  lista: string,
  total: number,
  partes: Parte[],
  transferencias: { de: string; para: string; valor: number }[] = [],
  pix = "",
): string {
  if (partes.length === 0) return "";
  const iguais = partes.every((p) => p.valor === partes[0].valor);
  const linhas = [
    `${lista}: ${fmtBRL(total)} dividido por ${partes.length} ${partes.length === 1 ? "pessoa" : "pessoas"}`,
    iguais ? `${fmtBRL(partes[0].valor)} para cada um.` : "",
    ...partes.map((p) => `• ${p.nome}: ${fmtBRL(p.valor)}`),
    transferencias.length ? "Acerto:" : "",
    ...transferencias.map((t) => `• ${t.de} → ${t.para}: ${fmtBRL(t.valor)}`),
    pix.trim() ? `Pix: ${pix.trim()}` : "",
  ];
  return linhas.filter(Boolean).join("\n");
}

// Nome digitado para a divisão: sem espaço sobrando, até 40 letras, sem repetir (sem diferença de maiúscula).
export function limparNome(nome: string, jaTem: string[]): string | null {
  const limpo = nome.trim().replace(/\s+/g, " ").slice(0, 40);
  if (!limpo) return null;
  const igual = (a: string) => a.toLocaleLowerCase("pt-BR") === limpo.toLocaleLowerCase("pt-BR");
  return jaTem.some(igual) ? null : limpo;
}

// A barra "Estou no mercado" e o cartão de progresso abrem a mesma folha de divisão.
export const EVENTO_DIVIDIR = "dividir-a-conta";
