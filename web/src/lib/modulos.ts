// Módulos que cada pessoa escolhe ver (decisão de 03/11/2026: pergunta no 1º acesso, vale por pessoa, muda em Mais →
// Escolher módulos). A escolha fica nos metadados da conta (`modulos`), como o aceite dos termos: viaja no token, sem
// consulta ao banco. Ocultar tira do menu e do Início; não apaga nada e a página continua abrindo pelo endereço.
// Ordem fixa do menu, do mais importante para o menos (pedido de 13/11/2026): Planejar (orçamento e contas fixas) vem
// primeiro na barra lateral e no "Mais". A vaga da barra do celular vai para o 1º ativo que não seja o Planejar
// (moduloNaBarra), então o Mercado continua nela, à mão dentro do supermercado (decisão D1 de 06/11/2026).
export const MODULOS = [
  {
    id: "planejar",
    label: "Planejar",
    href: "/orcamento",
    descricao: "Orçamento do mês, contas fixas, provisões e metas.",
    periodo: true,
  },
  {
    id: "mercado",
    label: "Mercado",
    href: "/compras",
    descricao: "Lista de compras compartilhada: montem juntos e risquem no mercado.",
    periodo: false,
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
  // Casa, Casal e Pets não são finança: só aparecem para quem os ligar (decisões de 12/11 e 14/11/2026). Quem já
  // tinha escolhido os módulos antes não os tem na lista gravada, então ficam desligados.
  {
    id: "casa",
    label: "Casa",
    href: "/casa",
    descricao: "Enxoval, eletrodomésticos e garantias por cômodo, e a rotina da casa.",
    periodo: false,
  },
  {
    id: "casal",
    label: "Casal",
    href: "/casal",
    descricao: "Agenda do casal e lugares que vocês querem conhecer.",
    periodo: false,
  },
  {
    id: "pets",
    label: "Pets",
    href: "/pets",
    descricao: "Ficha de cada pet, vacinas, vermífugo, banho e tosa com data, e o gasto do mês.",
    periodo: false,
  },
] as const;

export type ModuloId = (typeof MODULOS)[number]["id"];
export const TODOS_OS_MODULOS: ModuloId[] = MODULOS.map((m) => m.id);
export const MODULOS_PATH = "/modulos";

// O módulo que ganha a vaga da barra do celular: o 1º ligado, menos o Planejar, que já abre por Finanças ("Fundos &
// Orçamento"). Os outros ligados ficam no "Mais".
export function moduloNaBarra(modulos: ModuloId[]): ModuloId | undefined {
  return TODOS_OS_MODULOS.find((id) => id !== "planejar" && modulos.includes(id));
}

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
