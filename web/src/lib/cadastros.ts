// Cadastros que a família edita sozinha: categorias e formas de pagamento.

import { normalizarDescricao } from "@/lib/lancamentos";

// Os 4 grupos (nivel1) que o app entende: é o grupo que decide em que tipo de lançamento a categoria
// aparece (categoriaServeTipo). Por isso a tela de edição não deixa trocar o grupo de uma categoria
// que já tem lançamentos: um gasto não pode virar "Receita" por baixo dos panos.
export const GRUPOS_CATEGORIA = ["Despesa Fixa", "Despesa Variável", "Investimento", "Receita"] as const;
export type GrupoCategoria = (typeof GRUPOS_CATEGORIA)[number];

export const ehGrupoCategoria = (valor: unknown): valor is GrupoCategoria =>
  typeof valor === "string" && (GRUPOS_CATEGORIA as readonly string[]).includes(valor);

// Nome de categoria ou forma: aparado, espaços repetidos viram um só, de 1 a 60 caracteres.
export function nomeDeCadastro(bruto: string): string | null {
  const nome = bruto.replace(/\s+/g, " ").trim();
  return nome.length >= 1 && nome.length <= 60 ? nome : null;
}

// Categoria e subcategoria: a categoria é o nivel2 ("Moradia"); cada linha da tabela é uma subcategoria, gravada com o
// nome da categoria na frente ("Moradia - Água"), porque o nome é único na família: "Carro - Manutenção" e
// "Moradia - Manutenção" convivem. Dentro da categoria (ou num atalho) aparece só "Água".
const SEP = " - ";
export const nomeCurto = (nome: string): string => (nome.includes(SEP) ? nome.slice(nome.indexOf(SEP) + SEP.length) : nome);

// O prefixo que um nome já tem ("Moradia - "), para renomear "Água" sem a subcategoria sair da categoria.
export const prefixoDe = (nome: string): string => (nome.includes(SEP) ? nome.slice(0, nome.indexOf(SEP) + SEP.length) : "");

// Põe o prefixo na frente, sem repetir quando quem digitou já o escreveu. Devolve null se passar de 60 letras.
export function nomeComPrefixo(bruto: string, prefixo: string): string | null {
  const nome = nomeDeCadastro(bruto);
  if (!nome) return null;
  return prefixo && !nome.startsWith(prefixo) ? nomeDeCadastro(prefixo + nome) : nome;
}
export const prefixoDaCategoria = (categoria: string): string => `${categoria}${SEP}`;

// Agrupa por categoria, em ordem alfabética, e as subcategorias pelo nome curto.
export function porCategoria<T extends { nome: string; nivel2: string }>(itens: T[]): { categoria: string; itens: T[] }[] {
  const mapa = new Map<string, T[]>();
  for (const c of itens) mapa.set(c.nivel2, [...(mapa.get(c.nivel2) ?? []), c]);
  return [...mapa.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
    .map(([categoria, lista]) => ({
      categoria,
      itens: lista.sort((a, b) => nomeCurto(a.nome).localeCompare(nomeCurto(b.nome), "pt-BR")),
    }));
}

// A categoria que já existe com o mesmo nome em outra grafia ("transporte - pedagio" = "Transporte - Pedágio"). O banco
// só barra o nome idêntico; esta comparação evita a quase-duplicata que ele deixaria passar.
export function categoriaDeMesmoNome<T extends { nome: string }>(categorias: T[], nome: string): T | undefined {
  const chave = normalizarDescricao(nome);
  return categorias.find((c) => normalizarDescricao(c.nome) === chave);
}

// Sugeridas do dia a dia que o cadastro padrão (0001) não tem. Famílias novas já as ganham; as antigas, pelo botão
// "Adicionar sugeridas" na tela de categorias.
export const CATEGORIAS_SUGERIDAS: { nome: string; nivel1: GrupoCategoria; nivel2: string }[] = [
  { nome: "Transporte - Pedágio", nivel1: "Despesa Variável", nivel2: "Transporte" },
  { nome: "Transporte - Manutenção do carro", nivel1: "Despesa Variável", nivel2: "Transporte" },
  { nome: "Transporte - Seguro/IPVA", nivel1: "Despesa Variável", nivel2: "Transporte" },
];

// As sugeridas que a família ainda não tem. Já ter "Pedágio" em outra categoria (ou com outra grafia) conta como ter.
export function sugeridasQueFaltam(existentes: { nome: string }[]): typeof CATEGORIAS_SUGERIDAS {
  const curtos = new Set(existentes.map((c) => normalizarDescricao(nomeCurto(c.nome))));
  return CATEGORIAS_SUGERIDAS.filter((s) => !curtos.has(normalizarDescricao(nomeCurto(s.nome))));
}

// Tipo de uma categoria criada no meio de um lançamento. Investimento aparece em gasto e em receita, então a
// subcategoria segue a mãe; no resto, receita para receita e despesa variável para gasto (conta fixa nasce no Planejar).
export function grupoDaNova(tipo: "Despesa" | "Receita", grupoDaMae?: string): GrupoCategoria {
  if (grupoDaMae === "Investimento") return "Investimento";
  return tipo === "Receita" ? "Receita" : "Despesa Variável";
}

// "Crédito" é o que liga o parcelamento no formulário e o status dos fixos no cartão: trocar o
// nome ou apagar quebraria os dois, então esta forma fica protegida.
export const formaEhCredito = (nome: string): boolean => nome.trim().toLowerCase() === "crédito";
