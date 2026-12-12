# Mercado: várias listas à vista, modo "Estou no mercado" e dividir a conta

Pedido do Afonso em 12/12/2026. Prompt estruturado (skill vibecoding-decision-advisor), análise do estado atual, pesquisa, conselho e plano em fatias. Execução sem pausas pedida pelo dono: só param o que mexe em banco real ou muda o objetivo.

## 1. Como está hoje (análise do código em `mercado-item-marca`, ae7e011)

Ordem da tela `/compras` (`app/(app)/compras/page.tsx`), de cima para baixo:

1. Cabeçalho "Mercado".
2. Chips das listas (F039), **só quando há mais de uma lista** ou a única não se chama "Mercado". Não há como criar lista daqui.
3. Campo de adicionar item (F030–F033), sugestões.
4. Botão "Comparar embalagens" (F037).
5. Cartão de progresso: "No carrinho X de Y", subtotal, barra, total estimado.
6. Faixa do orçamento do mercado no mês.
7. Seções do corredor, "No carrinho" (com Finalizar e Só limpar), "Não tinha e depois".
8. **"Nova lista"** (F040) num `<details>` recolhido, **depois de toda a lista**.
9. "Opções desta lista" (excluir).
10. Despensa (F043).

Problemas:

- **Criar lista fica no fim da página.** Com uma lista de 30 itens, é preciso rolar tudo para achar. E como os chips só aparecem com 2 listas, a primeira lista nova é invisível como conceito: ninguém sabe que pode ter outra.
- **Não há divisão de custo com outras pessoas.** O `FinalizarCompraModal` só escolhe o responsável dentro da família (casal/membro). Num churrasco com amigos de fora do app, a conta é feita fora (calculadora, WhatsApp).
- **Não existe "estou comprando".** A tela só infere a compra (`comprando` = tem item no carrinho e item pendente) para manter a tela acesa. Não há tempo de compra, e o total do carrinho fica num cartão no meio da página, que some ao rolar.
- **Comparar embalagens** já existe (F037, F058, `lib/embalagem.ts`, preço por 100 g/100 ml/un). Falta só estar à mão durante a compra.
- **Visual:** vários cartões empilhados com títulos em caixa alta; o que importa durante a compra (total e progresso) rola para fora da vista. Um app de lista põe o seletor de listas no topo e o resumo da compra preso ao polegar.

Dados: `listas_compras` (nome, `compartilhada_com`), `itens_compra` (preço, quantidade, situação, `comprado_em`), `products_catalog`, `pantry_items`. Nada guarda participantes externos nem o início de uma compra.

## 2. Pesquisa (12/12)

- **Várias listas:** AnyList, Bring!, OurGroceries e Listonic mantêm listas separadas por loja ou ocasião, trocadas no topo, e cada lista compartilhada com quem precisa ([NerdWallet](https://www.nerdwallet.com/finance/learn/best-grocery-list-apps), [Hackceleration](https://hackceleration.com/labs/use-case/shared-grocery-list-app)). A discussão do app Open Food Facts sugere a ação "Criar lista" junto do seletor, e contagem de itens por lista ([issue 4041](https://github.com/openfoodfacts/smooth-app/issues/4041)).
- **Modo de compra com total corrente:** Price It, Grocery Budget, Plateful e CartCal mostram o total do carrinho atualizado a cada item marcado, contra o orçamento da ida ([Price It](https://apps.apple.com/us/app/price-it/id698937213), [Grocery Budget](https://apps.apple.com/app/id6749287517)). Um app aumentou a altura das linhas no modo compra para marcar com o polegar.
- **Dividir a conta:** Splitwise, Tricount e Splitser; o padrão mais simples é dividir igual e **tocar no nome para tirar** quem não participa ([Splitwise](https://apps.apple.com/us/app/splitwise/id458023433), [Tricount](https://apps.apple.com/br/app/tricount-dividir-contas/id349866256), [modelo de divisor](https://lovable.dev/templates/apps/finance/bill-splitter)). Reclamação recorrente do Splitwise: 15 minutos para dividir um almoço. A Serasa sugere calcular a parte por pessoa a partir da lista **antes** da compra e cobrar por Pix ([Serasa](https://www.serasa.com.br/blog/churrasco-na-copa-como-dividir-os-gastos/)).
- **Comparar embalagens:** os apps de preço por unidade pedem só preço e tamanho e destacam o melhor na hora ([Unit Price Comparison](https://apps.apple.com/us/app/-/id1221859915)). O nosso já faz isso.

## 3. Prompt estruturado

```markdown
# Contexto e Objetivo
App "Fundo!" (web/: Next.js 16, React 19, TS strict, Supabase, Vitest). No Mercado (/compras): criar lista fica no fim da
página; ninguém percebe que dá para ter várias listas (ex.: "Churrasco"); não dá para dividir o custo com quem não está
no app; e durante a compra o total do carrinho rola para fora da vista e não há noção de tempo. Resultado esperado: listas
no topo com "+ Nova lista" numa folha; um modo "Estou no mercado" com tempo, carrinho × previsto e atalho para comparar
embalagens, preso ao polegar; e "Dividir a conta" entre pessoas (da família ou de fora), em partes iguais que fecham
nos centavos, com texto pronto para mandar.

# Fase 1: Inspeção (sem alterar arquivos)
1. Leia CLAUDE.md, web/DESIGN.md, web/docs/FUNCIONALIDADES.md (F037, F039–F042), web/docs/MOTOR_E_PSICOLOGIA.md (Ψ1, Ψ8).
2. Skills: frontend-design, nextjs-architecture, financial-domain (divisão em centavos), testing-qa, code-review-fundoamado.
   Sem banco nesta etapa: se algo exigir migração, pare e descreva.
3. Confira /compras no localhost (banco de teste) a 360 px.

# Fase 2: Conselho (6), votação e plano
Arquiteto front-end, Designer de interface, Produto e psicologia de compra, Integridade financeira, Guardião das regras,
Pragmático. Votar entre (A) tudo sem migração, guardando no aparelho o que é de uma pessoa só; (B) migração para
participantes e início da compra no banco; (C) A agora e B quando a divisão virar "a receber" no Extrato.
Execução sem pausa, pedida pelo dono; só param migração e banco real.

# Diretrizes
- Mobile primeiro, 360 px, alvos ≥ 44 px, safe-area, tokens do DESIGN.md, sem cor nova.
- Reaproveitar .sheet, .chips, .segmento, .row-action-btn, .btn-submit, ComparadorEmbalagens.
- Dinheiro em centavos inteiros: as partes somam o total exato; o centavo que sobra vai para as primeiras pessoas.
- Tom neutro (Ψ8): "previsto", nunca bronca por passar.

# Segurança e riscos
- Sem migração, sem actions novas. O que fica no aparelho (participantes, início da compra) não é dado financeiro e não
  vai para o servidor. Nenhum lançamento novo é criado pela divisão.
- Branch própria, PR; nada na main, nada de --force.

# Guardrails
- Não mexer em fechar_compra, totais gravados, nem no fluxo de Finalizar.
- Função listada que muda de lugar entra como "Movido" em FUNCIONALIDADES.md; função nova entra no fim.
```

## 4. Conselho

**Arquiteto front-end.** O seletor de listas e a folha de nova lista são Server Component + o `ActionForm` que já existe, só mudam de lugar. O modo mercado é um Client Component pequeno que lê `localStorage` (por lista e por aparelho), porque quem está no mercado é uma pessoa só. Divisão: lógica pura em `lib/racha.ts` com teste; componente client com folha. Nada de estado global.

**Designer de interface.** Seletor como faixa de chips rolável no topo, com "+ Nova lista" sempre visível como primeiro chip (padrão de abas de lista). Durante a compra, uma barra fixa acima da barra de abas com três informações: tempo, carrinho × previsto, e dois botões (Comparar, Dividir). Fundo branco, borda `--card-bd`, sem cor nova; o valor do carrinho em 700. Sair do modo é um toque.

**Produto e psicologia (Ψ1, Ψ8).** O ganho é tirar a conta da cabeça: "R$ 182 de ≈ R$ 240" e "23 min". Passar do previsto aparece como fato ("R$ 12 acima do previsto"), sem vermelho. Dividir deve levar menos de 30 segundos: as pessoas da família já vêm marcadas, nomes de fora se digitam uma vez e ficam guardados para a próxima vez daquela lista. Cobrar antes (pela estimativa) é tão útil quanto depois: a divisão usa o carrinho se houver, senão o previsto, e o valor é editável.

**Integridade financeira.** Dividir em centavos inteiros: `base = floor(total/n)`, o resto vai um centavo para cada uma das primeiras pessoas; soma = total sempre (teste com 100,00 / 3 e 0,01 / 2). A divisão é uma conta, não um lançamento: não toca saldo, não duplica gasto. Registrar "a receber" de cada pessoa é fase seguinte, com o domínio de Pagar e receber.

**Guardião das regras.** F039 (várias listas) e F040 (Só eu vejo, dentro de Nova lista) mudam de lugar: o dono pediu explicitamente, registrar como "Movido" com a data. Funções novas no fim da tabela (F061 modo mercado, F062 dividir a conta) com marcador conferido pelo teste. Nada some: "Opções desta lista" e o resto continuam onde estão.

**Pragmático.** Sem migração agora. O que pede banco (participantes compartilhados entre aparelhos, cobrança registrada, histórico de tempo de compra) não tem uso provado. Cronômetro em minutos, sem segundos correndo (menos render, menos ansiedade). Comparar já existe: só ganhar atalho.

### Votação

| Especialista | A (sem migração) | B (migração) | C (A agora, B depois) |
|---|---|---|---|
| Arquiteto front-end | | | ✓ |
| Designer | ✓ | | |
| Produto e psicologia | | | ✓ |
| Integridade financeira | | | ✓ |
| Guardião das regras | ✓ | | |
| Pragmático | ✓ | | |

Placar: A 3, C 3, B 0. A e C fazem o mesmo código agora; C só anota a fase seguinte. Vence **C** (inclui A).

## 5. Plano em fatias (sem migração)

1. **Listas no topo.** Chips sempre visíveis no topo com "+ Nova lista" primeiro; a folha (`.sheet`) tem o nome com atalhos (Mercado, Churrasco, Farmácia) e o "Quem vê". Sai o `<details>` "Nova lista" do fim. Verificação: teste de presença (F039/F040), 360 px.
2. **Estou no mercado.** Botão "Começar compra" no cartão de progresso; ativo, mostra uma barra fixa acima das abas com o tempo (min), "Carrinho R$ X de ≈ R$ Y" e atalhos Comparar e Dividir; "Encerrar" sai do modo. A tela fica acesa enquanto o modo está ativo. Guardado em `localStorage` por lista; expira em 12 h. Verificação: teste da função de tempo, 360 px.
3. **Dividir a conta.** Folha com o valor (carrinho ou previsto, editável), pessoas (família já marcada; nomes de fora adicionados e lembrados por lista neste aparelho; tocar tira da conta), a parte de cada uma e "Enviar" (compartilhar do celular ou copiar). Verificação: testes de `lib/racha.ts` (centavos fecham), 360 px.
4. **Fase seguinte (não feita):** transformar as partes em "a receber" em Pagar e receber; participantes no banco para os dois aparelhos verem; contagem de itens por lista no chip.


## 6. Listas, modo mercado, comparador e divisão (12/12/2026)

Pedido do dono, com conselho de seis especialistas antes de implementar.

| # | Decisão | Placar |
|---|---|---|
| D1 | Uma coluna de ~680 px no computador, sem dois painéis | 6 a 0 |
| D2 | Participantes em tabela própria (`lista_participantes`) | 5 a 1 |
| D3 | Rateio em `lancamento_rateios`, escrito só por função do banco | 6 a 0 |
| D4 | Quantidade continua texto; a conta aparece escrita ("2 × R$ 5,50 = R$ 11,00") | 6 a 0 |
| D5 | Início do cronômetro guardado no aparelho | 6 a 0 |
| D6 | Ordem das categorias tirada da última compra | 4 a 2 |
| D7 | Marcação otimista com nova tentativa, sem fila offline | 6 a 0 |
| D8 | Só "duplicar lista", sem modelos à parte | 6 a 0 |
| D9 | Colunas novas; listas atuais viram Rotina | 6 a 0 |
| D10 | Observação do item em coluna própria | 6 a 0 |

O rateio é registro: não entra no saldo nem na Divisão da casa. O acerto entre pessoas fica para a Fase 6.
