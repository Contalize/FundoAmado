// Pets (0029): ficha do animal e cuidados com data. Lógica pura, sem banco: a tela e as actions usam daqui.
// O app não receita. Os intervalos abaixo são sugestão editável, tirada da pesquisa de 14/11/2026
// (VISAO_PRODUTO §3.12): antirrábica e polivalente com reforço anual; vermífugo do adulto a cada 3 a 6 meses.
// Antipulgas, banho e consulta não têm intervalo único (depende do produto e do animal), então ficam em branco.

import { somarDias } from "@/lib/periodo";

export const ESPECIES = { cao: "Cão", gato: "Gato", outro: "Outro" } as const;
export type Especie = keyof typeof ESPECIES;
// hasOwn, não `in`: "toString" e "constructor" existem em todo objeto e passariam como espécie.
export const ehEspecie = (v: string): v is Especie => Object.hasOwn(ESPECIES, v);

export const TIPOS_CUIDADO = [
  { id: "vacina", rotulo: "Vacina", intervalo: 365 },
  { id: "vermifugo", rotulo: "Vermífugo", intervalo: 90 },
  { id: "antipulgas", rotulo: "Antipulgas e carrapatos", intervalo: null },
  { id: "banho_tosa", rotulo: "Banho e tosa", intervalo: null },
  { id: "consulta", rotulo: "Consulta", intervalo: null },
  // Ração é compra que se repete: a data feita é a da compra, o intervalo é quantos dias o saco dura (30 é só sugestão).
  { id: "racao", rotulo: "Ração", intervalo: 30 },
  { id: "outro", rotulo: "Outro", intervalo: null },
] as const;
export type TipoCuidado = (typeof TIPOS_CUIDADO)[number]["id"];
export const tipoDeCuidado = (id: string) => TIPOS_CUIDADO.find((t) => t.id === id) ?? null;

// O botão que move as datas: para ração é uma compra, não um procedimento.
export const rotuloDoFeito = (tipo: string) => (tipo === "racao" ? "Comprei hoje" : "Feito hoje");
export const msgDoFeito = (tipo: string, nome: string) => (tipo === "racao" ? `${nome}: compra registrada.` : `${nome}: feito hoje.`);

export interface Pet {
  id: string;
  nome: string;
  especie: Especie;
  nascido_em: string | null;
  peso_kg: number | null;
}

export interface CuidadoPet {
  id: string;
  pet_id: string;
  tipo: TipoCuidado;
  nome: string;
  feito_em: string | null;
  proximo_em: string | null;
  intervalo_dias: number | null;
}

const partes = (iso: string) => iso.split("-").map(Number) as [number, number, number];

// "2 anos e 3 meses", "1 ano", "5 meses", "menos de 1 mês". Datas AAAA-MM-DD; nascimento no futuro: null.
export function idadeDoPet(nascidoEm: string | null, hoje: string): string | null {
  if (!nascidoEm || nascidoEm > hoje) return null;
  const [an, mn, dn] = partes(nascidoEm);
  const [ah, mh, dh] = partes(hoje);
  const meses = (ah - an) * 12 + (mh - mn) - (dh < dn ? 1 : 0);
  if (meses < 1) return "menos de 1 mês";
  const anos = Math.floor(meses / 12);
  const resto = meses % 12;
  const txtAnos = anos === 1 ? "1 ano" : `${anos} anos`;
  const txtMeses = resto === 1 ? "1 mês" : `${resto} meses`;
  if (anos === 0) return txtMeses;
  return resto === 0 ? txtAnos : `${txtAnos} e ${txtMeses}`;
}

// Dias de hoje até a data (negativo = já passou). Meio-dia UTC: horário de verão não desloca a conta.
export function diasAte(dataIso: string, hoje: string): number {
  const t = (iso: string) => new Date(`${iso}T12:00:00Z`).getTime();
  return Math.round((t(dataIso) - t(hoje)) / 86_400_000);
}

export type NivelPrazo = "atrasado" | "perto" | "longe";
export const DIAS_DE_AVISO = 7;

// O que a tela mostra ao lado do cuidado. "perto" = hoje ou nos próximos 7 dias.
export function prazoDoCuidado(proximoEm: string | null, hoje: string): { nivel: NivelPrazo; texto: string } | null {
  if (!proximoEm) return null;
  const dias = diasAte(proximoEm, hoje);
  if (dias < 0) return { nivel: "atrasado", texto: dias === -1 ? "Atrasado há 1 dia" : `Atrasado há ${-dias} dias` };
  if (dias === 0) return { nivel: "perto", texto: "Hoje" };
  if (dias === 1) return { nivel: "perto", texto: "Amanhã" };
  return { nivel: dias <= DIAS_DE_AVISO ? "perto" : "longe", texto: `Em ${dias} dias` };
}

// A próxima data depois de feito: só existe para cuidado que repete.
export function proximoDepoisDe(feitoEm: string, intervaloDias: number | null): string | null {
  return intervaloDias ? somarDias(feitoEm, intervaloDias) : null;
}

// Mais urgente primeiro; os sem próxima data (só o registro do que foi feito) ficam no fim.
export function ordenarCuidados<T extends { proximo_em: string | null; nome: string }>(cuidados: T[]): T[] {
  return [...cuidados].sort((a, b) => {
    if (a.proximo_em && b.proximo_em) return a.proximo_em.localeCompare(b.proximo_em) || a.nome.localeCompare(b.nome);
    if (a.proximo_em) return -1;
    if (b.proximo_em) return 1;
    return a.nome.localeCompare(b.nome);
  });
}
