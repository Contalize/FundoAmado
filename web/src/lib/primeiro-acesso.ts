// Primeiro acesso (decisão de 12/11/2026): três perguntas no lugar da lista de módulos. A resposta liga os módulos,
// cria o projeto pelo modelo que já existe e cadastra os fixos, para a Sobra aparecer já no primeiro dia. Funções puras:
// a action só grava o que sai daqui.
import { numero, porcentagem, texto } from "./form";
import { dataNaFaixa } from "./lancamentos";
import { ANCORA_DO_MODELO, MODELOS, problemaDaAncora, type ModeloProjeto } from "./modelos";
import { TODOS_OS_MODULOS, type ModuloId } from "./modulos";

export const MOMENTOS: readonly {
  id: string;
  rotulo: string;
  liga: string; // o que a pessoa vê embaixo da opção
  modulos: readonly ModuloId[];
  modelo: ModeloProjeto | null;
}[] = [
  { id: "contas", rotulo: "Organizar as contas da casa", liga: "Planejar e Mercado", modulos: ["planejar", "mercado"], modelo: null },
  {
    id: "casamento",
    rotulo: "Vamos casar",
    liga: "um projeto Casamento com etapas e tarefas",
    modulos: ["projetos", "tarefas", "planejar"],
    modelo: "casamento",
  },
  {
    id: "reforma",
    rotulo: "Reforma ou mudança",
    liga: "um projeto Reforma e a Casa",
    modulos: ["projetos", "tarefas", "casa"],
    modelo: "reforma",
  },
  { id: "imovel", rotulo: "Comprar imóvel", liga: "um projeto Imóvel", modulos: ["projetos", "planejar"], modelo: "imovel" },
  { id: "viagem", rotulo: "Viagem", liga: "um projeto Viagem", modulos: ["projetos"], modelo: "viagem" },
  { id: "pets", rotulo: "Temos pet em casa", liga: "Pets (ficha, vacinas, banho e tosa e gastos)", modulos: ["pets"], modelo: null },
];

// A categoria vai pelo nome: as que vêm prontas com a família são achadas; a que falta (não há "Aluguel" entre as
// iniciais) é criada com esse nome, em vez de o fixo cair numa categoria adivinhada.
export const FIXOS_SUGERIDOS = [
  { id: "aluguel", descricao: "Aluguel", categoria: "Moradia - Aluguel", nivel2: "Moradia", daFamilia: true },
  { id: "condominio", descricao: "Condomínio", categoria: "Moradia - Condomínio", nivel2: "Moradia", daFamilia: true },
  { id: "luz", descricao: "Luz", categoria: "Moradia - Luz", nivel2: "Moradia", daFamilia: true },
  { id: "agua", descricao: "Água", categoria: "Moradia - Água", nivel2: "Moradia", daFamilia: true },
  { id: "internet", descricao: "Internet", categoria: "Moradia - Internet/TV", nivel2: "Moradia", daFamilia: true },
  { id: "celular", descricao: "Celular", categoria: "Celular", nivel2: "Pessoal", daFamilia: false },
  { id: "plano", descricao: "Plano de saúde", categoria: "Saúde - Plano de Saúde", nivel2: "Saúde", daFamilia: false },
] as const;

export type FixoSugerido = (typeof FIXOS_SUGERIDOS)[number];
export const DIA_PADRAO = 10;

// A divisão só se pergunta com 2+ pessoas e sem parte combinada ainda: quem entra por convite não desfaz o que o outro
// já combinou na Divisão.
export function perguntarDivisao(partes: (number | null)[]): boolean {
  return partes.length > 1 && !partes.every((p) => p != null);
}

export interface RespostasPrimeiroAcesso {
  modulos: ModuloId[];
  projetos: { modelo: ModeloProjeto; data: string }[];
  partes: number[] | null; // na ordem de `membros`; só em "proporcional"
  fixos: { fixo: FixoSugerido; valor: number; dia: number }[];
}

// `modelosAtivos`: modelos que a família já tem em projeto ativo (quem entra por convite): o momento só liga os módulos,
// sem pedir data nem criar outro projeto.
export function lerPrimeiroAcesso(
  formData: FormData,
  membros: string[],
  comDivisao: boolean,
  modelosAtivos: readonly string[] = [],
): { ok: true; respostas: RespostasPrimeiroAcesso } | { ok: false; erro: string } {
  const marcados = formData.getAll("momento");
  const momentos = MOMENTOS.filter((m) => marcados.includes(m.id));
  const modulos = TODOS_OS_MODULOS.filter((id) => momentos.some((m) => m.modulos.includes(id)));

  const projetos: RespostasPrimeiroAcesso["projetos"] = [];
  for (const m of momentos) {
    if (!m.modelo || modelosAtivos.includes(m.modelo)) continue;
    const data = texto(formData, `data_${m.id}`);
    if (!data) return { ok: false, erro: `Falta a data em "${m.rotulo}": ${ANCORA_DO_MODELO[m.modelo]}.` };
    if (!dataNaFaixa(data)) return { ok: false, erro: "Informe uma data entre os anos 2000 e 2100." };
    const problema = problemaDaAncora(m.modelo, data);
    if (problema) return { ok: false, erro: `${MODELOS[m.modelo].nome}: ${problema}` };
    projetos.push({ modelo: m.modelo, data });
  }

  let partes: number[] | null = null;
  if (comDivisao && texto(formData, "divisao") === "proporcional") {
    const lidas = membros.map((id) => porcentagem(formData.get(`parte_${id}`)));
    if (lidas.some((p) => p === null)) return { ok: false, erro: "Informe a parte de cada pessoa, de 0 a 100%." };
    const centesimos = lidas.map((p) => Math.round((p ?? 0) * 100));
    if (centesimos.reduce((s, c) => s + c, 0) !== 10000) return { ok: false, erro: "As partes precisam somar 100%." };
    partes = centesimos.map((c) => c / 100);
  }

  const marcadosFixos = formData.getAll("fixo");
  const fixos: RespostasPrimeiroAcesso["fixos"] = [];
  for (const fixo of FIXOS_SUGERIDOS) {
    if (!marcadosFixos.includes(fixo.id)) continue;
    const valor = Math.round(numero(formData, `valor_${fixo.id}`) * 100) / 100;
    if (!(valor > 0)) return { ok: false, erro: `Informe o valor de ${fixo.descricao}.` };
    const diaBruto = texto(formData, `dia_${fixo.id}`);
    const dia = diaBruto ? Number(diaBruto) : DIA_PADRAO;
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) return { ok: false, erro: `Dia de vencimento inválido em ${fixo.descricao}.` };
    fixos.push({ fixo, valor, dia });
  }

  return { ok: true, respostas: { modulos, projetos, partes, fixos } };
}
