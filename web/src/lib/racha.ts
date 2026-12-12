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

// Texto para mandar no grupo (WhatsApp, etc.): o total, quantas pessoas e a parte de cada uma.
export function textoDaDivisao(lista: string, total: number, partes: Parte[]): string {
  if (partes.length === 0) return "";
  const iguais = partes.every((p) => p.valor === partes[0].valor);
  const linhas = [
    `${lista}: ${fmtBRL(total)} dividido por ${partes.length} ${partes.length === 1 ? "pessoa" : "pessoas"}`,
    iguais ? `${fmtBRL(partes[0].valor)} para cada um.` : "",
    ...partes.map((p) => `• ${p.nome}: ${fmtBRL(p.valor)}`),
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
