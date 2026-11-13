import { dataNaFaixa } from "./lancamentos";
import { hojeSP, somarDias } from "./periodo";

// Modelos de projeto (Fase 2 do motor, docs/PLANO_MOTOR_DE_PROJETO.md): etapas e tarefas que o app cria sozinho a
// partir do PRAZO do projeto (`data_limite`, a âncora). Tudo conta para trás: prazo = âncora − diasAntes (negativo =
// depois da âncora). `fonte` é o código em docs/VISAO_PRODUTO.md §8 quando o PRAZO (a data que a pessoa vê) vem de
// lá; null = "prazo sugerido" na tela, editável, a confirmar pela pesquisa. A ordem das etapas e as durações que não
// viram data ficam citadas no comentário de cada modelo, não em `fonte`. Regras do conteúdo:
//   • faixa na fonte → meio da faixa, com a fonte da faixa (mês = 30 dias); data calculada por nós → null;
//   • "Pedir 3 orçamentos de X" fica 30 dias antes de fechar X (plano, decisão 4) e é sempre sugerido;
//   • nada de valor em reais; linguagem neutra (P2: nenhum papel fixo, vale para qualquer composição);
//   • chave = "<modelo>.<nome>", única entre TODOS os modelos: o que a pessoa já mexeu fica no projeto com a chave
//     depois do Desfazer, e outro modelo aplicado depois não pode esbarrar nela (on conflict do nothing na 0022).
// Limites (0004/0005/0022): ≤ 20 etapas e ≤ 80 tarefas por modelo; nome ≤ 80, título ≤ 120, chave ≤ 60.

export type ModeloProjeto = "casamento" | "reforma" | "imovel" | "viagem";

export interface EtapaDoModelo {
  chave: string;
  nome: string;
  diasAntes: number;
  fonte: string | null; // null = prazo sugerido
}

export interface TarefaDoModelo {
  chave: string;
  titulo: string;
  etapa: string | null; // chave da etapa do mesmo modelo
  diasAntes: number;
  fonte: string | null; // null = prazo sugerido
}

export const MODELOS: Record<
  ModeloProjeto,
  { nome: string; icone: string; etapas: EtapaDoModelo[]; tarefas: TarefaDoModelo[] }
> = {
  // Âncora = o dia do casamento. Faixas 12–9, 9–6, 6–4 e 3 meses [F3] e 1 mês/semana [F4], com as do legado
  // (12–9, 6–3, mês e semana do evento) e o "depois" pedido em §3.1. Trilha civil [F5]: a habilitação entra entre 90 e
  // 15 dias antes (proclamas por 15 dias; a certidão vale 90) → meio = 53. Religioso: só o genérico, sem assumir qual.
  casamento: {
    nome: "Casamento",
    icone: "💍",
    etapas: [
      { chave: "casamento.12-9-meses", nome: "12 a 9 meses antes: espaço, buffet e convidados", diasAntes: 270, fonte: "F3" },
      { chave: "casamento.9-6-meses", nome: "9 a 6 meses antes: foto, música e trajes", diasAntes: 180, fonte: "F3" },
      { chave: "casamento.6-4-meses", nome: "6 a 4 meses antes: convites, decoração e transporte", diasAntes: 120, fonte: "F3" },
      { chave: "casamento.3-meses", nome: "3 meses antes: alianças, beleza e convites", diasAntes: 90, fonte: "F3" },
      { chave: "casamento.1-mes", nome: "1 mês antes: confirmações", diasAntes: 30, fonte: "F4" },
      { chave: "casamento.civil", nome: "Casamento civil: habilitação no cartório", diasAntes: 15, fonte: "F5" },
      { chave: "casamento.semana", nome: "Semana do casamento", diasAntes: 0, fonte: "F4" },
      { chave: "casamento.depois", nome: "Depois do casamento", diasAntes: -60, fonte: null },
    ],
    tarefas: [
      { chave: "casamento.teto", titulo: "Definir o teto do orçamento, com reserva para imprevistos", etapa: "casamento.12-9-meses", diasAntes: 330, fonte: null },
      { chave: "casamento.convidados", titulo: "Estimar o número de convidados", etapa: "casamento.12-9-meses", diasAntes: 315, fonte: "F3" },
      { chave: "casamento.estilo", titulo: "Definir o estilo e o horário da festa", etapa: "casamento.12-9-meses", diasAntes: 315, fonte: "F3" },
      { chave: "casamento.orcamentos-espaco", titulo: "Pedir 3 orçamentos de espaço", etapa: "casamento.12-9-meses", diasAntes: 345, fonte: null },
      { chave: "casamento.espaco", titulo: "Fechar o espaço, com contrato por escrito", etapa: "casamento.12-9-meses", diasAntes: 315, fonte: "F3" },
      { chave: "casamento.orcamentos-buffet", titulo: "Pedir 3 orçamentos de buffet", etapa: "casamento.12-9-meses", diasAntes: 345, fonte: null },
      { chave: "casamento.degustacao", titulo: "Fazer a degustação do buffet", etapa: "casamento.12-9-meses", diasAntes: 330, fonte: null },
      { chave: "casamento.buffet", titulo: "Fechar o buffet, com cardápio e número de convidados no contrato", etapa: "casamento.12-9-meses", diasAntes: 315, fonte: "F3" },
      { chave: "casamento.religioso", titulo: "Se houver cerimônia religiosa: reservar a data e perguntar o que é exigido", etapa: "casamento.12-9-meses", diasAntes: 315, fonte: "F3" },
      { chave: "casamento.orcamentos-foto", titulo: "Pedir 3 orçamentos de fotografia e vídeo", etapa: "casamento.9-6-meses", diasAntes: 255, fonte: null },
      { chave: "casamento.foto", titulo: "Fechar fotografia e vídeo, com horas e entregas no contrato", etapa: "casamento.9-6-meses", diasAntes: 225, fonte: "F3" },
      { chave: "casamento.orcamentos-musica", titulo: "Pedir 3 orçamentos de música", etapa: "casamento.9-6-meses", diasAntes: 255, fonte: null },
      { chave: "casamento.musica", titulo: "Fechar a música da cerimônia e da festa", etapa: "casamento.9-6-meses", diasAntes: 225, fonte: "F3" },
      { chave: "casamento.trajes", titulo: "Escolher os trajes", etapa: "casamento.9-6-meses", diasAntes: 225, fonte: "F3" },
      { chave: "casamento.lua-de-mel", titulo: "Definir o destino da lua de mel", etapa: "casamento.9-6-meses", diasAntes: 225, fonte: "F3" },
      { chave: "casamento.orcamentos-decoracao", titulo: "Pedir 3 orçamentos de decoração e flores", etapa: "casamento.6-4-meses", diasAntes: 180, fonte: null },
      { chave: "casamento.decoracao", titulo: "Fechar a decoração e as flores", etapa: "casamento.6-4-meses", diasAntes: 150, fonte: "F3" },
      { chave: "casamento.convites-encomendar", titulo: "Encomendar os convites", etapa: "casamento.6-4-meses", diasAntes: 150, fonte: "F3" },
      { chave: "casamento.trajes-provas", titulo: "Fazer as primeiras provas dos trajes", etapa: "casamento.6-4-meses", diasAntes: 150, fonte: "F3" },
      { chave: "casamento.transporte", titulo: "Combinar o transporte do dia", etapa: "casamento.6-4-meses", diasAntes: 150, fonte: "F3" },
      { chave: "casamento.hospedagem", titulo: "Indicar hospedagem para quem vem de fora", etapa: "casamento.6-4-meses", diasAntes: 150, fonte: "F3" },
      { chave: "casamento.lembrancas", titulo: "Escolher as lembranças", etapa: "casamento.6-4-meses", diasAntes: 150, fonte: "F3" },
      { chave: "casamento.aliancas", titulo: "Comprar as alianças", etapa: "casamento.3-meses", diasAntes: 90, fonte: "F3" },
      { chave: "casamento.convites-enviar", titulo: "Enviar os convites", etapa: "casamento.3-meses", diasAntes: 90, fonte: "F3" },
      { chave: "casamento.trajes-acessorios", titulo: "Fechar trajes e acessórios", etapa: "casamento.3-meses", diasAntes: 90, fonte: "F3" },
      { chave: "casamento.beleza", titulo: "Agendar cabelo e maquiagem do dia", etapa: "casamento.3-meses", diasAntes: 90, fonte: "F3" },
      { chave: "casamento.despedidas", titulo: "Combinar as despedidas, se houver", etapa: "casamento.3-meses", diasAntes: 90, fonte: "F3" },
      { chave: "casamento.confirmados", titulo: "Fechar a lista de confirmados", etapa: "casamento.1-mes", diasAntes: 30, fonte: "F4" },
      { chave: "casamento.buffet-numero", titulo: "Passar o número final de convidados ao buffet", etapa: "casamento.1-mes", diasAntes: 30, fonte: "F4" },
      { chave: "casamento.provas-finais", titulo: "Fazer as últimas provas dos trajes", etapa: "casamento.1-mes", diasAntes: 30, fonte: "F4" },
      { chave: "casamento.pendencias", titulo: "Conferir o que falta pagar a cada fornecedor", etapa: "casamento.1-mes", diasAntes: 30, fonte: "F4" },
      { chave: "casamento.civil-local", titulo: "Decidir onde será o civil: no cartório ou no local da festa", etapa: "casamento.civil", diasAntes: 315, fonte: "F3" },
      { chave: "casamento.civil-documentos", titulo: "Juntar os documentos da habilitação civil (confira a lista no cartório)", etapa: "casamento.civil", diasAntes: 315, fonte: "F3" },
      { chave: "casamento.regime-de-bens", titulo: "Escolher o regime de bens (pacto antenupcial, se for o caso)", etapa: "casamento.civil", diasAntes: 60, fonte: null },
      { chave: "casamento.civil-habilitacao", titulo: "Dar entrada na habilitação no cartório, com 2 testemunhas", etapa: "casamento.civil", diasAntes: 53, fonte: "F5" },
      { chave: "casamento.civil-certidao", titulo: "Retirar a certidão de habilitação (vale 90 dias)", etapa: "casamento.civil", diasAntes: 15, fonte: "F5" },
      { chave: "casamento.fornecedores", titulo: "Confirmar horários e endereços com todos os fornecedores", etapa: "casamento.semana", diasAntes: 7, fonte: "F4" },
      { chave: "casamento.equipe-apoio", titulo: "Definir quem ajuda no dia e quem fala com os fornecedores", etapa: "casamento.semana", diasAntes: 7, fonte: "F4" },
      { chave: "casamento.pagamentos-finais", titulo: "Quitar os pagamentos finais", etapa: "casamento.depois", diasAntes: -7, fonte: null },
      { chave: "casamento.documentos", titulo: "Atualizar os documentos, se alguém mudar de nome", etapa: "casamento.depois", diasAntes: -30, fonte: null },
      { chave: "casamento.entregas", titulo: "Cobrar a entrega do álbum e do vídeo", etapa: "casamento.depois", diasAntes: -60, fonte: null },
    ],
  },

  // Âncora = o fim da obra (dia da entrega). Todos os prazos são sugeridos: as fontes dão ordem e durações, não datas.
  // Ordem das etapas ("de dentro para fora, de cima para baixo, do bruto para o fino"): F16. 3 a 4 meses no total para
  // ~70 m²: F16 (lemos como a obra, 105 dias; a divisão entre as etapas é nossa). Pontos de controle: F16 (caçamba,
  // teste de pressão 24 h, estanqueidade 72 h, cura do contrapiso 7–14 dias, marcenaria leva 30–45 dias e vai em
  // paralelo → encomenda 38 dias antes da instalação). ART/RRT e síndico antes de começar: F17. Última parcela só
  // depois da verificação: F18.
  reforma: {
    nome: "Reforma",
    icone: "🔨",
    etapas: [
      { chave: "reforma.planejamento", nome: "Planejamento e projeto", diasAntes: 105, fonte: null },
      { chave: "reforma.demolicao", nome: "Demolição e remoção", diasAntes: 95, fonte: null },
      { chave: "reforma.alvenaria", nome: "Alvenaria e contrapiso", diasAntes: 80, fonte: null },
      { chave: "reforma.eletrica", nome: "Instalações elétricas", diasAntes: 70, fonte: null },
      { chave: "reforma.hidraulica", nome: "Instalações hidráulicas", diasAntes: 60, fonte: null },
      { chave: "reforma.impermeabilizacao", nome: "Impermeabilização", diasAntes: 52, fonte: null },
      { chave: "reforma.revestimentos", nome: "Revestimentos e pisos", diasAntes: 35, fonte: null },
      { chave: "reforma.forro", nome: "Forro e gesso", diasAntes: 25, fonte: null },
      { chave: "reforma.pintura", nome: "Pintura e acabamento", diasAntes: 12, fonte: null },
      { chave: "reforma.marcenaria", nome: "Marcenaria e esquadrias", diasAntes: 5, fonte: null },
      { chave: "reforma.entrega", nome: "Limpeza e entrega", diasAntes: 0, fonte: null },
    ],
    tarefas: [
      { chave: "reforma.escopo", titulo: "Listar o que muda em cada cômodo", etapa: "reforma.planejamento", diasAntes: 150, fonte: null },
      { chave: "reforma.teto", titulo: "Definir o teto do orçamento, com reserva de 10 a 20% para imprevistos", etapa: "reforma.planejamento", diasAntes: 150, fonte: null },
      { chave: "reforma.orcamentos-mao-de-obra", titulo: "Pedir 3 orçamentos de mão de obra", etapa: "reforma.planejamento", diasAntes: 135, fonte: null },
      { chave: "reforma.orcamentos-materiais", titulo: "Pedir 3 orçamentos de materiais", etapa: "reforma.planejamento", diasAntes: 120, fonte: null },
      { chave: "reforma.contrato", titulo: "Fechar o contrato por escrito: etapas, prazos, pagamento por etapa e garantia", etapa: "reforma.planejamento", diasAntes: 120, fonte: null },
      { chave: "reforma.art", titulo: "Providenciar ART/RRT se a obra mexer em estrutura, elétrica, hidráulica ou gás", etapa: "reforma.planejamento", diasAntes: 105, fonte: null },
      { chave: "reforma.sindico", titulo: "Avisar o síndico e conferir as regras e os horários do condomínio", etapa: "reforma.planejamento", diasAntes: 105, fonte: null },
      { chave: "reforma.cacamba", titulo: "Cadastrar a caçamba na Prefeitura", etapa: "reforma.demolicao", diasAntes: 105, fonte: null },
      { chave: "reforma.pontos-eletricos", titulo: "Definir os pontos de tomada, interruptor e iluminação", etapa: "reforma.eletrica", diasAntes: 80, fonte: null },
      { chave: "reforma.teste-pressao", titulo: "Fazer o teste de pressão da hidráulica (24 h) antes de fechar as paredes", etapa: "reforma.hidraulica", diasAntes: 60, fonte: null },
      { chave: "reforma.teste-estanqueidade", titulo: "Fazer o teste de estanqueidade da impermeabilização (72 h)", etapa: "reforma.impermeabilizacao", diasAntes: 52, fonte: null },
      { chave: "reforma.acabamentos", titulo: "Escolher e comprar pisos, revestimentos, louças e metais", etapa: "reforma.revestimentos", diasAntes: 70, fonte: null },
      { chave: "reforma.cura-contrapiso", titulo: "Antes do piso: conferir a cura do contrapiso (7 a 14 dias)", etapa: "reforma.revestimentos", diasAntes: 52, fonte: null },
      { chave: "reforma.cores", titulo: "Escolher as cores da pintura", etapa: "reforma.pintura", diasAntes: 30, fonte: null },
      { chave: "reforma.orcamentos-marcenaria", titulo: "Pedir 3 orçamentos de marcenaria", etapa: "reforma.marcenaria", diasAntes: 65, fonte: null },
      { chave: "reforma.marcenaria-encomendar", titulo: "Encomendar a marcenaria: leva de 30 a 45 dias para produzir", etapa: "reforma.marcenaria", diasAntes: 50, fonte: null },
      { chave: "reforma.limpeza", titulo: "Agendar a limpeza pós-obra", etapa: "reforma.entrega", diasAntes: 7, fonte: null },
      { chave: "reforma.vistoria", titulo: "Fazer a vistoria final e anotar as pendências", etapa: "reforma.entrega", diasAntes: 3, fonte: null },
      { chave: "reforma.pagamento-final", titulo: "Pagar a última parcela só com as pendências resolvidas", etapa: "reforma.entrega", diasAntes: 0, fonte: null },
      { chave: "reforma.garantias", titulo: "Guardar notas fiscais, garantias e a ART/RRT", etapa: "reforma.entrega", diasAntes: 0, fonte: null },
    ],
  },

  // Âncora = a entrega das chaves. Ordem das etapas (compra financiada): F21. Ordem do cartório (matrícula → certidões
  // → ITBI → escritura → registro): F22. O único número das fontes é a aprovação do crédito em até ~40 dias: F21 (a
  // etapa termina 40 dias depois de os documentos irem ao banco). Os outros intervalos são nossos → sugeridos.
  imovel: {
    nome: "Imóvel",
    icone: "🏠",
    etapas: [
      { chave: "imovel.planejamento", nome: "Planejamento financeiro", diasAntes: 210, fonte: null },
      { chave: "imovel.financiamento", nome: "Simulação do financiamento", diasAntes: 180, fonte: null },
      { chave: "imovel.busca", nome: "Busca e visitas", diasAntes: 120, fonte: null },
      { chave: "imovel.proposta", nome: "Proposta e negociação", diasAntes: 100, fonte: null },
      { chave: "imovel.credito", nome: "Aprovação do crédito: vistoria e análise jurídica", diasAntes: 60, fonte: "F21" },
      { chave: "imovel.documentacao", nome: "Documentos e contrato de compra e venda", diasAntes: 45, fonte: null },
      { chave: "imovel.cartorio", nome: "ITBI, escritura e registro", diasAntes: 10, fonte: null },
      { chave: "imovel.chaves", nome: "Entrega das chaves", diasAntes: 0, fonte: null },
    ],
    tarefas: [
      { chave: "imovel.entrada", titulo: "Definir quanto cabe de entrada e de parcela", etapa: "imovel.planejamento", diasAntes: 240, fonte: null },
      { chave: "imovel.custos-extras", titulo: "Reservar os custos além da entrada: ITBI, escritura e registro", etapa: "imovel.planejamento", diasAntes: 240, fonte: null },
      { chave: "imovel.documentos-renda", titulo: "Separar RG, CPF e comprovantes de renda de quem vai financiar", etapa: "imovel.financiamento", diasAntes: 195, fonte: null },
      { chave: "imovel.simulacoes", titulo: "Pedir 3 simulações de financiamento, em bancos diferentes", etapa: "imovel.financiamento", diasAntes: 180, fonte: null },
      { chave: "imovel.criterios", titulo: "Definir bairro, tamanho e o que não pode faltar", etapa: "imovel.busca", diasAntes: 180, fonte: null },
      { chave: "imovel.visitas", titulo: "Visitar os imóveis da lista curta", etapa: "imovel.busca", diasAntes: 120, fonte: null },
      { chave: "imovel.proposta-escrita", titulo: "Fazer a proposta por escrito", etapa: "imovel.proposta", diasAntes: 100, fonte: null },
      { chave: "imovel.enviar-banco", titulo: "Enviar ao banco os documentos do crédito (a aprovação leva até uns 40 dias)", etapa: "imovel.credito", diasAntes: 100, fonte: null },
      { chave: "imovel.avaliacao", titulo: "Acompanhar a avaliação do imóvel pelo banco", etapa: "imovel.credito", diasAntes: 75, fonte: null },
      { chave: "imovel.matricula", titulo: "Pedir a matrícula atualizada do imóvel", etapa: "imovel.documentacao", diasAntes: 55, fonte: null },
      { chave: "imovel.certidoes", titulo: "Pedir as certidões de quem vende", etapa: "imovel.documentacao", diasAntes: 50, fonte: null },
      { chave: "imovel.contrato", titulo: "Revisar o contrato de compra e venda, de preferência com advogado", etapa: "imovel.documentacao", diasAntes: 45, fonte: null },
      { chave: "imovel.itbi", titulo: "Pagar o ITBI na prefeitura", etapa: "imovel.cartorio", diasAntes: 35, fonte: null },
      { chave: "imovel.escritura", titulo: "Assinar a escritura (confirme antes no cartório os documentos e os custos)", etapa: "imovel.cartorio", diasAntes: 25, fonte: null },
      { chave: "imovel.registro", titulo: "Registrar a escritura no cartório de imóveis", etapa: "imovel.cartorio", diasAntes: 10, fonte: null },
      { chave: "imovel.orcamentos-mudanca", titulo: "Pedir 3 orçamentos de mudança", etapa: "imovel.chaves", diasAntes: 30, fonte: null },
      { chave: "imovel.vistoria-entrega", titulo: "Vistoriar o imóvel na entrega das chaves", etapa: "imovel.chaves", diasAntes: 0, fonte: null },
      { chave: "imovel.contas", titulo: "Transferir as contas de luz, água e gás", etapa: "imovel.chaves", diasAntes: 0, fonte: null },
    ],
  },

  // Âncora = o dia da partida. Itens do checklist do legado (passaporte por pessoa, seguro, passagens, hospedagem,
  // passeios, câmbio, chip) e da §3.1. Todos os prazos são sugeridos. Comprar as passagens cedo e parcelar: F15 (sem
  // número). Itens de viagem ao exterior começam com "Se for ao exterior".
  viagem: {
    nome: "Viagem",
    icone: "✈️",
    etapas: [
      { chave: "viagem.planejamento", nome: "Planejamento", diasAntes: 150, fonte: null },
      { chave: "viagem.reservas", nome: "Passagens e reservas", diasAntes: 45, fonte: null },
      { chave: "viagem.documentos", nome: "Documentos e seguro", diasAntes: 30, fonte: null },
      { chave: "viagem.semana", nome: "Semana da viagem", diasAntes: 0, fonte: null },
    ],
    tarefas: [
      { chave: "viagem.teto", titulo: "Definir o teto da viagem, com reserva para imprevistos", etapa: "viagem.planejamento", diasAntes: 150, fonte: null },
      { chave: "viagem.roteiro", titulo: "Definir o roteiro e quantos dias em cada lugar", etapa: "viagem.planejamento", diasAntes: 150, fonte: null },
      { chave: "viagem.orcamentos-passagens", titulo: "Pedir 3 orçamentos de passagens", etapa: "viagem.reservas", diasAntes: 135, fonte: null },
      { chave: "viagem.passagens", titulo: "Comprar as passagens cedo, para pagar parcelado", etapa: "viagem.reservas", diasAntes: 120, fonte: null },
      { chave: "viagem.orcamentos-hospedagem", titulo: "Pedir 3 orçamentos de hospedagem", etapa: "viagem.reservas", diasAntes: 105, fonte: null },
      { chave: "viagem.hospedagem", titulo: "Reservar a hospedagem", etapa: "viagem.reservas", diasAntes: 90, fonte: null },
      { chave: "viagem.passeios", titulo: "Reservar os passeios principais", etapa: "viagem.reservas", diasAntes: 45, fonte: null },
      { chave: "viagem.passaporte", titulo: "Se for ao exterior: conferir a validade do passaporte de cada pessoa", etapa: "viagem.documentos", diasAntes: 120, fonte: null },
      { chave: "viagem.visto", titulo: "Se for ao exterior: ver se o destino pede visto ou vacina", etapa: "viagem.documentos", diasAntes: 120, fonte: null },
      { chave: "viagem.seguro", titulo: "Contratar o seguro viagem", etapa: "viagem.documentos", diasAntes: 30, fonte: null },
      { chave: "viagem.cambio", titulo: "Se for ao exterior: comprar moeda ou ativar o cartão internacional", etapa: "viagem.semana", diasAntes: 7, fonte: null },
      { chave: "viagem.chip", titulo: "Se for ao exterior: contratar chip internacional ou roaming", etapa: "viagem.semana", diasAntes: 7, fonte: null },
      { chave: "viagem.checkin", titulo: "Fazer o check-in e separar os documentos", etapa: "viagem.semana", diasAntes: 1, fonte: null },
    ],
  },
};

const IDS = Object.keys(MODELOS);

export function ehModelo(v: unknown): v is ModeloProjeto {
  return typeof v === "string" && IDS.includes(v);
}

// Prazo calculado antes de hoje: a etapa vai para hoje; a tarefa fica sem prazo (decisão de 13/11/2026). Pôr todas
// em hoje deixava dezenas "atrasadas" juntas no dia seguinte; o modelo não sabe quando fazê-las, então não inventa
// uma data (Ψ8). AAAA-MM-DD compara como texto. A 0026 deixa aplicar_modelo aceitar a tarefa sem prazo.
export function gerarCronograma(
  modelo: ModeloProjeto,
  ancora: string,
  hoje: string,
): {
  etapas: { chave: string; nome: string; prazo: string }[];
  tarefas: { chave: string; titulo: string; prazo: string | null; etapa_chave: string | null }[];
} {
  const prazo = (diasAntes: number) => somarDias(ancora, -diasAntes);
  const { etapas, tarefas } = MODELOS[modelo];
  return {
    etapas: etapas.map((e) => {
      const p = prazo(e.diasAntes);
      return { chave: e.chave, nome: e.nome, prazo: p < hoje ? hoje : p };
    }),
    tarefas: tarefas.map((t) => {
      const p = prazo(t.diasAntes);
      return { chave: t.chave, titulo: t.titulo, prazo: p < hoje ? null : p, etapa_chave: t.etapa };
    }),
  };
}

// true quando a etapa ou tarefa do modelo não tem fonte (a tela mostra "prazo sugerido"); chave desconhecida → false.
export function ehSugerido(modelo: ModeloProjeto, chave: string): boolean {
  const { etapas, tarefas } = MODELOS[modelo];
  const entrada = [...etapas, ...tarefas].find((x) => x.chave === chave);
  return entrada ? entrada.fonte === null : false;
}

// O dia que conta para trás em cada modelo (rótulo do campo de data no Novo projeto e no primeiro acesso).
export const ANCORA_DO_MODELO: Record<ModeloProjeto, string> = {
  casamento: "Data do casamento",
  reforma: "Fim da obra",
  imovel: "Entrega das chaves",
  viagem: "Data da partida",
};

// A âncora (prazo) que serve para montar o cronograma: no futuro, e com todos os prazos gerados dentro de 2000–2100
// (a etapa "depois" do casamento fica depois da âncora). Assim a RPC não recusa sempre a mesma data.
export function problemaDaAncora(modelo: ModeloProjeto, ancora: string): string | null {
  const hoje = hojeSP();
  if (ancora < hoje) return "Essa data já passou: escolha uma data futura para montar o cronograma.";
  const { etapas, tarefas } = gerarCronograma(modelo, ancora, hoje);
  if ([...etapas, ...tarefas].some((item) => item.prazo !== null && !dataNaFaixa(item.prazo))) {
    return "Com essa data o cronograma passaria de 2100: escolha uma data anterior.";
  }
  return null;
}

// Argumentos de aplicar_modelo (RPC da 0022, que confere e grava numa transação): o cronograma sai daqui e do prazo;
// nada dele é aceito pronto do formulário.
export function argsDoModelo(projetoId: string, householdId: string, modelo: ModeloProjeto, ancora: string) {
  const { etapas, tarefas } = gerarCronograma(modelo, ancora, hojeSP());
  return {
    p_projeto_id: projetoId,
    p_household_id: householdId,
    p_modelo: modelo,
    p_etapas: etapas,
    p_tarefas: tarefas,
  };
}
