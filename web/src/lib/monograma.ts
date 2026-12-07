// Monograma: iniciais com a cor aproximada da marca para cartões, contas e locais (iFood, Nubank…). Só texto e cor, sem
// logo nem imagem: nada de marca registrada no app e nenhuma requisição externa (a CSP continua fechada).

import { normalizarDescricao } from "@/lib/lancamentos";

export interface Monograma {
  iniciais: string;
  fundo: string;
  texto: string;
}

const TEXTO_CLARO = "#ffffff";
const TEXTO_ESCURO = "#22211f"; // --ink

// Cor aproximada de cada marca. `nomes`: como a marca aparece no nome da conta, já normalizado; casa por palavra
// inteira ("Cartão Nubank Afonso" é Nubank; "Internet" não é Inter). A mais específica vem antes ("99food" antes de "99").
const MARCAS: { nomes: string[]; iniciais: string; fundo: string }[] = [
  { nomes: ["nubank"], iniciais: "Nu", fundo: "#820ad1" },
  { nomes: ["itau"], iniciais: "It", fundo: "#ec7000" },
  { nomes: ["bradesco"], iniciais: "Br", fundo: "#cc092f" },
  { nomes: ["santander"], iniciais: "Sa", fundo: "#cc0000" },
  { nomes: ["banco do brasil", "bb"], iniciais: "BB", fundo: "#fcd116" },
  { nomes: ["inter", "banco inter"], iniciais: "In", fundo: "#ff7a00" },
  { nomes: ["caixa", "cef"], iniciais: "Cx", fundo: "#005ca9" },
  { nomes: ["c6", "c6 bank"], iniciais: "C6", fundo: "#242424" },
  { nomes: ["btg", "btg pactual"], iniciais: "BT", fundo: "#0d2a5c" },
  { nomes: ["xp"], iniciais: "XP", fundo: "#111111" },
  { nomes: ["picpay"], iniciais: "PP", fundo: "#11c76f" },
  { nomes: ["mercado pago"], iniciais: "MP", fundo: "#00b1ea" },
  { nomes: ["sicredi"], iniciais: "Si", fundo: "#3fa110" },
  { nomes: ["sicoob"], iniciais: "Sc", fundo: "#003641" },
  { nomes: ["ifood"], iniciais: "iF", fundo: "#dc1e2b" },
  { nomes: ["99food", "99 food"], iniciais: "9F", fundo: "#ffc20e" },
  { nomes: ["rappi"], iniciais: "Ra", fundo: "#ff441f" },
  { nomes: ["uairango", "uai rango"], iniciais: "UR", fundo: "#c8102e" },
  { nomes: ["aiqfome"], iniciais: "aq", fundo: "#7b1fa2" },
  { nomes: ["ze delivery"], iniciais: "Zé", fundo: "#ffd000" },
  { nomes: ["uber"], iniciais: "Ub", fundo: "#000000" },
  { nomes: ["99"], iniciais: "99", fundo: "#ffdd00" },
  { nomes: ["indrive"], iniciais: "iD", fundo: "#c1f11d" },
];

// Fora da lista: cores dos tokens do DESIGN.md (rosé escuro, verde do casal, âmbar, roxo, grafite), todas com texto branco
// acima de 4,5:1. Ficam de fora a terracota (4,4:1, e é a cor da despesa nos gráficos),
// o azul e o rosa (identidade de cada pessoa) e o azul da receita.
export const PALETA_MONOGRAMA = ["#8f5f5a", "#047857", "#b45309", "#7c3aed", "#4a4441"];

const PALAVRAS_DE_LIGACAO = new Set(["de", "da", "do", "das", "dos", "e"]);

// "Itaú  Personnalité" → ["itau", "personnalite"]; pontuação separa palavras ("Pague-Menos" → "pague", "menos").
const palavras = (nome: string): string[] =>
  normalizarDescricao(nome)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

function contemEmSequencia(todas: string[], parte: string[]): boolean {
  for (let i = 0; i + parte.length <= todas.length; i++) {
    if (parte.every((p, j) => todas[i + j] === p)) return true;
  }
  return false;
}

// Duas palavras: as iniciais delas ("Padaria do Zé" → "PZ"). Uma: as duas primeiras letras ("Carteira" → "Ca").
function iniciaisDe(nome: string): string {
  const partes = nome
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((p) => p && !PALAVRAS_DE_LIGACAO.has(p.toLowerCase()));
  if (partes.length === 0) return "?";
  if (partes.length === 1) {
    const [a = "", b = ""] = Array.from(partes[0]);
    return a.toUpperCase() + b.toLowerCase();
  }
  return (Array.from(partes[0])[0] + Array.from(partes[1])[0]).toUpperCase();
}

// Hash simples e estável (FNV-1a): o mesmo nome cai sempre na mesma cor, em qualquer aparelho.
function hash(texto: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function luminancia(hex: string): number {
  const canal = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(1) + 0.7152 * canal(3) + 0.0722 * canal(5);
}

// Razão de contraste WCAG entre duas cores "#rrggbb" (1 a 21).
export function contraste(a: string, b: string): number {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
}

// Texto branco ou grafite: o que ler melhor sobre o fundo (amarelo do BB pede grafite; roxo do Nubank, branco).
const textoPara = (fundo: string): string =>
  contraste(fundo, TEXTO_CLARO) >= contraste(fundo, TEXTO_ESCURO) ? TEXTO_CLARO : TEXTO_ESCURO;

export function monograma(nome: string): Monograma {
  const todas = palavras(nome);
  const marca = MARCAS.find((m) => m.nomes.some((n) => contemEmSequencia(todas, n.split(" "))));
  const fundo = marca?.fundo ?? PALETA_MONOGRAMA[hash(todas.join(" ")) % PALETA_MONOGRAMA.length];
  return { iniciais: marca?.iniciais ?? iniciaisDe(nome), fundo, texto: textoPara(fundo) };
}
