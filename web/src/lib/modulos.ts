// Módulos que cada pessoa escolhe ver (decisão de 03/11/2026: pergunta no 1º acesso, vale por pessoa, muda em Mais →
// Escolher módulos). A escolha fica nos metadados da conta (`modulos`), como o aceite dos termos: viaja no token, sem
// consulta ao banco. Ocultar tira do menu e do Início; não apaga nada e a página continua abrindo pelo endereço.
// Ordem fixa do menu: o 1º módulo ativo ocupa a barra do celular e os demais ficam no "Mais". Mercado vem primeiro porque
// se usa dentro do supermercado, com uma mão, e não pode ficar escondido (decisão D1 de 06/11/2026).
export const MODULOS = [
  {
    id: "mercado",
    label: "Mercado",
    href: "/compras",
    descricao: "Lista de compras compartilhada: montem juntos e risquem no mercado.",
    periodo: false,
  },
  {
    id: "planejar",
    label: "Planejar",
    href: "/orcamento",
    descricao: "Orçamento do mês, contas fixas, provisões e metas.",
    periodo: true,
  },
  {
    id: "projetos",
    label: "Projetos",
    href: "/projetos",
    descricao: "Reforma, imóvel, viagem: etapas, cotações e quanto já foi gasto.",
    periodo: false,
  },
  {
    id: "tarefas",
    label: "Tarefas",
    href: "/tarefas",
    descricao: "O que precisa ser feito e até quando, de cada um ou da família.",
    periodo: false,
  },
] as const;

export type ModuloId = (typeof MODULOS)[number]["id"];
export const TODOS_OS_MODULOS: ModuloId[] = MODULOS.map((m) => m.id);
export const MODULOS_PATH = "/modulos";

const ehModulo = (v: unknown): v is ModuloId => TODOS_OS_MODULOS.includes(v as ModuloId);

// O que a pessoa escolheu, na ordem do menu; null = ainda não escolheu (o proxy leva a /modulos).
export function modulosEscolhidos(metadados: unknown): ModuloId[] | null {
  if (typeof metadados !== "object" || metadados === null) return null;
  const escolha = (metadados as Record<string, unknown>).modulos;
  if (!Array.isArray(escolha)) return null;
  return TODOS_OS_MODULOS.filter((id) => escolha.includes(id));
}

// Caixas marcadas no formulário; o que não for módulo conhecido é descartado.
export function modulosDoFormulario(formData: FormData): ModuloId[] {
  const marcados = formData.getAll("modulo").filter(ehModulo);
  return TODOS_OS_MODULOS.filter((id) => marcados.includes(id));
}
