# Funcionalidades do FundoAmado

Antes de remover, esconder, mover ou mudar o jeito de usar (lugar, gesto, número de toques) de uma função listada aqui, pare, diga o antes e o depois e espere o aprovado do dono. Correção de bug que não muda o uso não precisa.

Linha nunca se apaga nem se renumera: muda o status (Ativo, Movido, Aposentado), a data e a decisão. Função nova entra no fim, no mesmo commit. "Toques" conta a partir da barra do app. Marcador: `arquivo em web/src` » `texto`, conferido por `src/lib/funcionalidades.test.ts`.

| ID | Função | Onde fica | Toques | Status | Data e decisão | Marcador |
|---|---|---|---|---|---|---|
| F001 | Resumo do mês | Início | 1 | Ativo | | `app/(app)/dashboard/page.tsx` » `Resumo do mês` |
| F002 | Marcar conta como paga pelo Início | Início, contas a vencer | 2 | Ativo | | `app/(app)/dashboard/page.tsx` » `Marcar pago` |
| F003 | Pular um fixo só neste mês | Início, linha do fixo | 2 | Ativo | | `app/(app)/dashboard/page.tsx` » `Pular este mês` |
| F004 | Trocar de mês | topo de Início e Finanças | 1 | Ativo | | `components/MonthSelector.tsx` » `Mês anterior` |
| F005 | Lançar gasto ou receita rápido | botão Lançar | 1 | Ativo | | `components/FabAcoesRapidas.tsx` » `<LancamentoRapido` |
| F006 | Falar o lançamento (voz) | botão Lançar | 2 | Ativo | | `components/lancamentos/LancamentoRapido.tsx` » `Falar o lançamento` |
| F007 | Lançamento "Só meu (privado)" | botão Lançar | 2 | Ativo | | `components/lancamentos/LancamentoRapido.tsx` » `Só meu (privado)` |
| F008 | Parcelar no cartão | botão Lançar, crédito | 3 | Ativo | | `components/lancamentos/LancamentoRapido.tsx` » `Número de parcelas` |
| F009 | Item de mercado pelo botão Lançar | Lançar > Item de mercado | 2 | Ativo | | `components/FabAcoesRapidas.tsx` » `Item de mercado` |
| F010 | Cupom fiscal (NFC-e) com conferência | Lançar > Cupom fiscal | 2 | Movido | 10/12: saiu do "Finalizar compra", fica só no Lançar | `components/FabAcoesRapidas.tsx` » `<ConfirmarCupom` |
| F011 | Transferir entre contas | Lançar > Transferir | 2 | Ativo | | `components/FabAcoesRapidas.tsx` » `/lancamentos/transferir` |
| F012 | Importar extrato OFX/CSV e desfazer | Finanças > Importar | 2 | Ativo | | `components/lancamentos/ImportarExtrato.tsx` » `Desfazer importação` |
| F013 | Extrato com filtros e totais | Finanças | 1 | Ativo | | `app/(app)/lancamentos/page.tsx` » `Totais do período` |
| F014 | Editar, repetir e excluir lançamento | Finanças, ações da linha | 2 | Ativo | | `components/lancamentos/LancamentoActions.tsx` » `Repetir lançamento` |
| F015 | Anexar comprovante | Finanças, "mais ações" | 3 | Ativo | | `components/lancamentos/LancamentoActions.tsx` » `Anexar comprovante` |
| F016 | A pagar e a receber | Finanças > A pagar e receber | 2 | Ativo | | `components/AbasExtrato.tsx` » `A pagar e receber` |
| F017 | Fluxo de caixa | Finanças > Fluxo de caixa | 2 | Ativo | | `app/(app)/lancamentos/fluxo-de-caixa/page.tsx` » `Quantos dias à frente` |
| F018 | Cartões e pagar fatura | Finanças > Cartões | 2 | Ativo | | `app/(app)/cartoes/page.tsx` » `Criar cartão` |
| F019 | Divisão da casa e acerto | Finanças > Divisão | 2 | Ativo | | `components/lancamentos/PainelDivisao.tsx` » `Registrar acerto` |
| F020 | Análises por lente | Finanças > Análises | 2 | Ativo | | `app/(app)/lancamentos/analises/page.tsx` » `Lente de análise` |
| F021 | Fixos (despesas e receitas) | Planejar > Fixos | 2 | Ativo | | `components/planejamento/ReceitasFixas.tsx` » `Salvar receita fixa` |
| F022 | Orçamento por categoria | Planejar > Orçamento | 2 | Ativo | | `app/(app)/orcamento/page.tsx` » `Salvar orçamento` |
| F023 | Provisões | Planejar > Provisões | 2 | Ativo | | `app/(app)/orcamento/page.tsx` » `Salvar provisão` |
| F024 | Metas | Planejar > Metas | 2 | Ativo | | `components/planejamento/AbaMetas.tsx` » `Criar meta` |
| F025 | Projetos e etapas | Projetos | 2 | Ativo | | `components/projetos/FormNovoProjeto.tsx` » `Criar projeto` |
| F026 | Cotações e escolher fornecedor | Projetos > Fornecedores | 3 | Ativo | | `components/projetos/EscolherCotacao.tsx` » `Escolher esta cotação` |
| F027 | Convidados do casamento | Projetos > Convidados | 3 | Ativo | | `components/projetos/PainelConvidadosCasamento.tsx` » `Adicionar família ou grupo` |
| F028 | Simuladores de imóvel e viagem | Projetos > Simulador | 3 | Ativo | | `app/(app)/projetos/[id]/page.tsx` » `Simulador de Viagem` |
| F029 | Tarefas | Tarefas | 2 | Ativo | | `app/(app)/tarefas/page.tsx` » `Salvar tarefa` |
| F030 | Mercado: adicionar item escrevendo | Mercado | 1 | Ativo | | `components/compras/AdicionarItem.tsx` » `Adicionar item com quantidade e preço opcional` |
| F031 | Mercado: adicionar item falando | Mercado | 2 | Ativo | | `components/compras/AdicionarItem.tsx` » `Falar item para a lista` |
| F032 | Mercado: bipar produto para a lista | Mercado, junto do campo | 2 | Movido | 11/12: aprovado; a folha do bipe pede o "Item da lista" (sugerido só pelo mesmo código ou por um único item que abre o nome do produto; senão vazio, com chips) e o produto fica à parte, no catálogo. O nome do item nunca é trocado pelo do produto | `components/compras/AdicionarItem.tsx` » `Bipar código de barras do produto` |
| F033 | Mercado: sugestões ("acabando" e frequentes) | Mercado, abaixo do campo | 2 | Ativo | | `components/compras/AdicionarItem.tsx` » `Itens frequentes` |
| F034 | Mercado: marcar item no carrinho | toque na caixa | 1 | Movido | 11/12: aprovado; o nome abre a ficha, só a caixa marca | `components/compras/ItemDaLista.tsx` » `role="checkbox"` |
| F035 | Mercado: mudar o preço na própria linha | toque no preço ou em "+ preço" | 1 | Movido | 12/12: pedido do dono; item sem preço ganhou o botão "+ preço"; a conta "2 × R$ 5,50 = R$ 11,00" aparece sob o nome | `components/compras/ItemDaLista.tsx` » `Alterar preço de` |
| F036 | Mercado: editar ou remover item (ficha) | toque no nome | 1 | Movido | 11/12: aprovado; saiu o "⋯". Facelift: "Remover" e "Salvar" fixos no rodapé; ao bipar na ficha, mais uma linha com a última compra do item de qualquer marca | `components/compras/EditarItem.tsx` » `Abrir ficha de` |
| F037 | Comparar embalagens | barra da compra ("Estou no mercado") ou ficha do item > Comparar | 2 | Movido | 12/12: pedido do dono; saiu o botão do alto da lista; compara várias, diz a economia pelo que vai levar e aplica ao item | `components/compras/ModoMercado.tsx` » `Comparar` |
| F038 | Comparar com compras parecidas | folha do produto bipado | 3 | Ativo | | `components/compras/ProdutoBipado.tsx` » `Comparar com compras parecidas` |
| F039 | Mercado: várias listas | topo do Mercado | 1 | Movido | 12/12: pedido do dono; as listas aparecem sempre no topo (antes, só com duas ou mais), com "+ Nova lista" ao lado | `app/(app)/compras/page.tsx` » `Listas de compras` |
| F040 | Lista "Só eu vejo" | Mercado > + Nova lista (topo) | 2 | Movido | 12/12: pedido do dono; "Nova lista" saiu do fim da página para uma folha aberta pelo chip "+ Nova lista" no topo, com atalhos de nome (Mercado, Churrasco…) e a lista criada já abre | `components/compras/NovaLista.tsx` » `Só eu vejo esta lista` |
| F041 | Repetir a última compra | Mercado com lista vazia | 1 | Ativo | | `app/(app)/compras/page.tsx` » `Repetir a última compra` |
| F042 | Finalizar compra e lançar o gasto | Mercado, com carrinho | 1 | Ativo | | `components/compras/FinalizarCompraModal.tsx` » `Finalizar compra` |
| F043 | Despensa | Mercado, bloco no fim | 2 | Movido | 10/12: nasce recolhida e foi para o fim | `app/(app)/compras/page.tsx` » `<PainelDespensa` |
| F044 | Repor da despensa para a lista | Despensa > Repor | 3 | Movido | 10/12: "Repor" não zera mais o estoque | `components/compras/PainelDespensa.tsx` » `Repor` |
| F045 | Casa: rotinas e itens da casa | Casa (módulo) | 2 | Ativo | | `app/(app)/casa/page.tsx` » `Salvar item da casa` |
| F046 | Casal: datas e ideias | Casal (módulo) | 2 | Ativo | | `app/(app)/casal/page.tsx` » `Salvar na lista do casal` |
| F047 | Pets: cuidados e gasto do pet | Pets (módulo) | 2 | Ativo | | `app/(app)/pets/page.tsx` » `Lançar gasto do pet` |
| F048 | Escolher módulos | Mais > Escolher módulos | 2 | Ativo | | `components/TabBar.tsx` » `Escolher módulos` |
| F049 | Categorias | Conta > Categorias | 3 | Ativo | | `app/(app)/conta/categorias/page.tsx` » `Criar categoria` |
| F050 | Contas e saldo | Conta > Contas | 3 | Ativo | | `app/(app)/conta/contas/page.tsx` » `Criar conta` |
| F051 | Formas de pagamento | Conta > Formas | 3 | Ativo | | `app/(app)/conta/formas/page.tsx` » `Criar forma` |
| F052 | Convidar alguém | Conta > Convites | 3 | Ativo | | `components/InviteCard.tsx` » `Gerar convite` |
| F053 | Regime de bens | Conta > Regime | 3 | Ativo | | `app/(app)/conta/page.tsx` » `/conta/regime` |
| F054 | Histórico de alterações e cópia CSV | Conta > Histórico | 3 | Ativo | | `app/(app)/conta/historico/page.tsx` » `Baixar uma cópia (CSV)` |
| F055 | Privacidade e termos | Conta | 3 | Ativo | | `app/(app)/conta/page.tsx` » `/privacidade` |
| F056 | Sair da conta | Conta | 3 | Ativo | | `components/LogoutButton.tsx` » `Sair da conta` |
| F057 | Mercado: bipar o código de um item da lista | ficha > Bipar código | 2 | Ativo | 11/12: novo | `components/compras/EditarItem.tsx` » `Bipar código` |
| F058 | Comparar pela ficha e usar o preço no item | ficha > Comparar | 2 | Ativo | 11/12: novo; 12/12: o botão passou a se chamar "Usar esta" | `components/compras/ComparadorEmbalagens.tsx` » `Usar esta` |
| F059 | Preço do pacote, por kg ou por litro | ficha > "O preço é" | 2 | Ativo | 11/12: novo | `components/compras/EditarItem.tsx` » `Por litro` |
| F060 | Marcar Comprei, Não tinha ou Depois (adiado não soma) | ficha, três blocos acima do rodapé | 2 | Movido | 11/12: novo; facelift aprovado: de chips para blocos | `components/compras/EditarItem.tsx` » `Não tinha` |
| F061 | Mercado: "Estou no mercado" (modo foco) | Mercado, antes da lista; resumo preso no alto e ações embaixo | 1 | Movido | 12/12: pedido do dono; vira tela de compra: somem as listas, o orçamento, as sugestões e a despensa até tocar em "Sair" (antes "Encerrar"); linhas e caixas maiores; o marcado desce na hora; Finalizar fica na barra | `components/compras/ModoMercado.tsx` » `Estou no mercado` |
| F062 | Mercado: dividir a conta entre pessoas | Mercado, cartão de progresso, barra da compra ou folha do Finalizar > Dividir; abre sozinha ao finalizar lista com participantes | 2 | Movido | 12/12: pedido do dono; igual, por partes ou por item, quem pagou (um ou mais), quem passa para quem, Pix no texto; as pessoas passam a ser os participantes da lista (antes, lembradas no aparelho); depois de finalizar, "Salvar divisão" registra junto do gasto (0040), sem mudar a Divisão da casa | `components/compras/DividirConta.tsx` » `Enviar a divisão` |
| F063 | Mercado: opções da lista (excluir) | "⋯" no cabeçalho da lista | 2 | Movido | 12/12: pedido do dono; saiu de "Opções desta lista" no fim da página | `components/compras/OpcoesDaLista.tsx` » `Excluir lista` |
| F064 | Mercado: lista de rotina ou evento, data, orçamento e participantes | + Nova lista, ou "⋯" da lista | 2 | Ativo | 12/12: novo (0039) | `components/compras/CamposDaLista.tsx` » `Quem participa` |
| F065 | Mercado: duplicar lista | "⋯" da lista | 2 | Ativo | 12/12: novo; lista já fechada copia a última compra | `components/compras/OpcoesDaLista.tsx` » `Duplicar lista` |
| F066 | Mercado: observação no item | ficha do item | 2 | Ativo | 12/12: novo (0039) | `components/compras/EditarItem.tsx` » `Observação` |
| F067 | Mercado: preço na hora de marcar | marcar item sem preço durante a compra | 1 | Ativo | 12/12: novo; dá para pular | `components/compras/FolhaDePreco.tsx` » `Salvar preço` |
| F068 | Mercado: descartar o que não foi comprado | folha do Finalizar | 2 | Ativo | 12/12: novo; o padrão é manter na lista | `components/compras/FinalizarCompraModal.tsx` » `Descartar` |
| F069 | Mercado: aviso de item repetido (somar à quantidade ou adicionar separado) | ao adicionar um item pelo campo rápido | 1 | Ativo | 12/12: novo; pedido do dono | `components/compras/AdicionarItem.tsx` » `Adicionar separado` |

## Pendências conhecidas

- Despensa em kg: um item da despensa com 5 kg, depois de comprar 1 pacote de 5 kg, passa a mostrar 6 kg (soma o número de pacotes, não o peso). Corrigir na fatia da despensa.
