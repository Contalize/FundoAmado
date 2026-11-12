# FundoAmado — Avaliação função por função, como usuário (12/11/2026)

> **Pergunta:** as funções que existem, com o método que aplicam, são algo que um usuário contrataria? O que está
> errado, o que pode ser mais automático, onde sobra ou falta botão.
> **Árvore lida:** branch `trabalho-09-10-nov` (`cfad00c`), o produto mais novo. A `main` (`4dffb2b`) é citada onde
> difere: ela **não tem** as correções de 09/11 que a auditoria de UX marca como feitas (Desfazer ao excluir, D1, D6,
> D8, D10, A05).
> **Como:** leitura do código de cada tela e das suas actions. Na branch, typecheck, lint e **790 testes passam**:
> nenhum dos defeitos abaixo aparece nos testes. **Não** foi visto rodando num aparelho.
> **Régua:** F×G e esforço de `AUDITORIA_LEIS_UX.md` §2 (F: D=4 S=3 M=2 R=1 × G: A=3 M=2 B=1; esforço P/M/G).
> Não repete `A01`–`A35`.

> **Status em 12/11/2026:** as 4 decisões do §8 foram aprovadas como recomendado e estão feitas na branch, sem push:
> E1–E6, a barra seguindo os módulos (L3) e o primeiro acesso do §6. Detalhes e commits: `VISAO_PRODUTO.md` §6,
> "Decisões tomadas em 12/11/2026". Seguem em aberto L1, L2, M1–M5 e C1–C3.

## 1. Contrataria?

| Função | O método | Contrataria? | O que impede hoje |
|---|---|---|---|
| **Divisão da casa** | Quem pagou × parte combinada, em centavos, acumulado com acertos, sugestão de quem passa quanto | **Sim.** É o melhor do app | O Lançar oferece 60/40 e 70/30 que a Divisão ignora (E3) |
| **Sobra do mês** (Início) | Pago + a pagar + o que ainda vem, premissa à vista | **Não ainda.** O método é o certo | Para casal que separa renda, o número sai errado (E1) |
| **Lançar** | Sugere categoria, valor e forma pelo histórico; Hoje/Ontem; parcelas | Sim, é rápido | Gasto e salário nascem "da família" por padrão (E4); cartão sem fatura (M2) |
| **Importar extrato** | OFX/CSV, acentos de banco, não duplica o digitado | Sim | Dono único para o arquivo inteiro (M3) |
| **Fixos** | Lançam sozinhos até 7 dias antes, pular mês, conferir o valor | Sim | Salário não pode ser fixo (M1) |
| **Metas** | Aporte sugerido por prazo, "guardar aporte do mês" | **Não.** O botão principal falha (E2) | E2 |
| **Projetos com modelo** | Casamento, reforma, imóvel, viagem: etapas e tarefas pelo prazo; cotação vira gasto | Sim, para quem está nesse momento | Nada grave encontrado |
| **Mercado** | Lista compartilhada, repetir última compra, fechar compra vira gasto | Talvez | Fechar compra pode sumir com a compra (E5); campo de cupom que dá mais trabalho (L1) |
| **Casa** (enxoval, garantias, rotina) | Inventário por cômodo; comprado vira gasto | Não | Gasto criado calado, com campos adivinhados (E6); rotina duplica Tarefas (L2) |
| **Casal** (agenda, ideias de passeio) | Lista de datas e lugares | Não | Não é finança e ocupa uma das 5 vagas da barra (L3) |
| **Simuladores** (imóvel, viagem, regime de bens) | Conta na tela | Não | Pedem a renda de novo e não salvam nada (M5) |

**Resumo:** eu pagaria pela Divisão, pela Sobra (depois do E1) e pelos Projetos com modelo. O resto ainda não se liga
ao dinheiro, ou se liga de um jeito que o usuário não vê.

## 2. Está errado: o número ou o botão não faz o que diz

### E1. A Sobra do mês conta 100% das despesas da família contra a renda de uma pessoa · D×A = 12 · M

- **O que acontece.** Cada pessoa só vê a própria renda privada, porque a política `can_see_resp` esconde o que é do
  parceiro (`0003_privacidade.sql:42`). Mas a Sobra soma **o valor inteiro** de cada despesa da família
  (`dashboard/page.tsx:354-355` na branch, `:371-372` na `main`). A parte combinada de cada um (`parte_pct`) existe e só
  a Divisão a usa.
- **Exemplo.** A ganha R$ 6.000 e B ganha R$ 4.000, cada um com o salário em "Só meu". O aluguel de R$ 3.000 é da
  família, e a parte combinada é 60/40.
  - **Sobra de A:** o Início mostra 6.000 − 3.000 = **R$ 3.000**. A parte de A no aluguel é R$ 1.800, então a sobra
    certa é **R$ 4.200**.
  - **Sobra de B:** o Início mostra 4.000 − 3.000 = **R$ 1.000**. A parte de B é R$ 1.200, então o certo é
    **R$ 2.800**.
  - **Renda lançada como "da família":** os dois veem R$ 7.000, a sobra da casa. Mesmo assim ficam de fora os gastos
    privados de cada um.
- **Correção.** Fazer da Sobra a **sua sobra**:
  - **Entra:** a sua renda e a sua parte da renda da família.
  - **Sai:** os seus gastos e a sua parte dos gastos, fixos e provisões da família. A parte é a combinada na Divisão,
    ou partes iguais quando ainda não há combinada.
  - **Explicação:** a premissa ganha a linha "sua parte das despesas da família (60%)".
  - **Teste:** o exemplo acima entra como teste em `projecao.test.ts`.

### E2. "Guardar aporte do mês" (Metas, só na branch) falha toda vez e soma duas vezes se repetir · M×A = 6 · P

- **Ordem do erro.** A action primeiro sobe o valor da meta e só depois grava o lançamento com `tipo: "Investimento"`
  (`orcamento/actions.ts:592-597` e `:633-643`). O banco só aceita `Despesa` ou `Receita` (`0001:128`). Como a
  categoria de Investimento vem semeada em toda família (`0001:230-232`), o insert falha **sempre**.
- **O que a pessoa vê.** A mensagem diz "Aporte registrado na meta, mas falhou ao lançar no extrato". A meta subiu e a
  Sobra não caiu, então o mesmo dinheiro aparece duas vezes. Quem toca de novo sobe a meta outra vez.
- **Mais dois defeitos na mesma action:**
  - Sem categoria de Investimento, o filtro `c.nivel1 === "Despesa" || c.nivel1 !== "Receita"` aceita qualquer
    categoria, e a escolhida é a primeira em ordem alfabética (`:625-628`).
  - A forma de pagamento é sempre a primeira da lista (`:629`).
- **Correção.**
  - Gravar `tipo: "Despesa"` com a categoria de Investimento, que a Divisão já exclui.
  - Gravar o lançamento **antes** da meta e, se o lançamento falhar, não tocar na meta.
  - Recusar o aporte quando não houver categoria de Investimento.

### E3. Os botões "Proporcional 60/40" e "70/30" não mudam nada (branch) · S×A = 9 · P

- **O que acontece.** Esses botões estão no Lançar (`LancamentoForm.tsx:448-472`) e no "Finalizar compra"
  (`FinalizarCompraModal.tsx:262-281`). Eles gravam `split_pct`, mas nenhum número do app lê esse campo: a Divisão usa
  a parte combinada da família (`divisao.ts:84-86`). A `main` dizia exatamente isso e por isso não perguntava
  (comentário em `LancamentoForm.tsx:110-112` da `main`).
- **Por que é grave.** Quem escolhe 70/30 acredita que dividiu 70/30, e o acerto sai 50/50. Além disso, "60/40" não
  diz quem fica com os 60.
- **Correção.** Tirar os chips, como estava na `main`. Se um dia a divisão por lançamento for desejada, ela entra na
  Divisão primeiro.

### E4. Gasto e salário nascem "da família" por padrão (branch), ao contrário da D6 · D×A = 12 · P

- **Padrão do gasto.** `LancamentoForm.tsx:100-102` põe "da família" em todo gasto novo quando há 2 pessoas. A D6
  (09/11) decidiu o contrário: o padrão **continua "eu"** (`AUDITORIA_LEIS_UX.md`, nota da D6). A `main` está certa
  (`:109`).
- **Padrão do salário.** O "+ Lançar" abre sem tipo (`FabAcoesRapidas.tsx:277`), e trocar para Receita não troca o
  dono (`escolherTipo`, `:218-225`). Por isso o salário digitado pelo atalho também vai para a família.
- **Efeito.** O parceiro vê o que era privado. Não há como "desver", e é o princípio P5 (privado).
- **Correção.** Voltar a linha da `main` e, ao trocar para Receita, voltar o dono para "Só meu".

### E5. "Finalizar compra" esconde a compra antes de gravar o gasto (branch) · R×A = 3 · P

- **O que acontece.** A action arquiva os itens comprados (`compras/actions.ts:417`) e só depois grava o lançamento
  (`:472`). Se o lançamento falhar, os itens somem da lista e o gasto não existe.
- **Correção.** Gravar o gasto primeiro e arquivar depois.

### E6. Marcar um item da Casa como "comprado" cria um gasto calado, com campos adivinhados (branch) · M×A = 6 · P

- **O que acontece.** `casa/actions.ts:107-149` grava a despesa sem avisar:
  - **categoria:** a primeira que casa com "casa" ou "moradia";
  - **forma de pagamento:** Pix, ou a primeira da lista;
  - **dono:** "da família", 50/50;
  - **pagador:** quem tocou no botão;
  - **data e situação:** hoje, já pago.
- **Efeito.** Se a compra foi em 10× no cartão, ou se foi o outro quem pagou, a Sobra e a Divisão ficam erradas e
  ninguém sabe por quê. O erro do insert é ignorado. Voltar o item para "desejado" não apaga o gasto.
- **Correção.** Abrir o Lançar já preenchido (nome, cômodo, valor), como o Mercado fazia, ou mostrar "Lançado R$ X em
  Moradia" com **Editar** e **Desfazer**.

## 3. Pode ser mais automático: o app pede o que já sabe

| # | Hoje | Proposta | F×G | Esforço |
|---|---|---|---|---|
| M1 | Salário não pode ser fixo: `recorrentes` não tem tipo, só despesa (`0002:23`; MOTOR R4: "Falta o fixo de receita"). Todo mês é digitado ou estimado pela média | Fixo de receita, que entra sozinho no dia como as contas | M×M = 4 | G (migração) |
| M2 | O cartão de crédito não tem fechamento nem vencimento (`formas_pagamento` só tem nome, `0001:108-114`). O app adivinha "é crédito" pelo nome conter "crédito" (`LancamentoForm.tsx:166`): "Cartão Nubank" não parcela | Forma do tipo cartão com dia de fechamento e de vencimento. A compra cai na fatura certa sozinha, como no Mobills (`PESQUISA_APPS_FINANCAS.md`) | D×M = 8 | G (migração) |
| M3 | No Importar, "De quem são estes lançamentos?" vale para o arquivo inteiro (`ImportarExtrato.tsx:288`), e um extrato real mistura o que é seu e o que é da família | Dono por linha na prévia, sugerido pelo histórico da descrição, como já se faz com a categoria (`:90`) | M×M = 4 | P–M |
| M4 | Casal → "Já fomos!" → "Lançar gasto" abre o Lançar vazio (`casal/page.tsx:232`) | Abrir já com o nome do lugar e a categoria de lazer | R×B = 1 | P |
| M5 | Os simuladores de imóvel e viagem e o painel de regime de bens (~860 linhas, sem nenhuma action) pedem a renda que o app já tem e não guardam nada | Ou saem, ou o resultado vira algo: "criar meta da entrada" no imóvel, "orçamento do projeto" na viagem | R×M = 2 | P (cortar) · M (ligar) |

## 4. Pode ter menos: botão, tela ou código

| # | Hoje | Proposta | F×G | Esforço |
|---|---|---|---|---|
| L1 | O "Finalizar compra" tem um campo "URL ou chave da NFC-e". A D7 pausou o cupom porque colar 44 dígitos dá mais trabalho que digitar o total. `fecharCompra` (`compras/actions.ts:318`) ficou sem botão: só os testes a chamam | Tirar o campo do cupom do modal até a leitura por câmera existir; apagar `fecharCompra` e o teste dela | S×B = 3 | P |
| L2 | Há dois lugares para afazeres da casa: "Rotina doméstica" na Casa, com repetição a cada N dias, e Tarefas, sem repetição (`0005_tarefas.sql`) | Repetição em Tarefas e a Rotina sai da Casa. Um lugar só para "o que precisa ser feito" | M×M = 4 | M |
| L3 | A barra do celular tem 5 abas fixas, Início · Finanças · Mercado · Casa · Casal (`TabBar.tsx:30-39`), qualquer que seja a escolha de módulos. O Planejar, que alimenta a Sobra, fica dentro de Finanças, e o Casal (agenda) tem vaga própria | A barra segue a escolha de módulos, como a `main` fazia. Casa e Casal só aparecem para quem os ligar | D×M = 8 | P |

## 5. Confiança

- **C1. Os testes não pegam E1–E6.**
  - **Por quê:** o mock do Supabase aceita qualquer `tipo`, então o check do banco que derruba o E2 nunca roda.
  - **Proposta:** um teste das actions que gravam lançamento (aporte, fechar compra, Casa, importar) contra o banco
    local (`npx supabase db start`, o mesmo usado para testar o backup).
  - **Esforço:** M.
- **C2. A branch depende de 0023–0025, que não estão no banco real.**
  - **Efeito:** Casa, Casal e Convidados leem com `?? []` e engolem o erro (`casal/page.tsx:73`, `casa/page.tsx:83`).
    Publicada assim, a branch mostra essas telas vazias e os botões delas falham.
- **C3. O código de barras do Mercado vai ao Open Food Facts** (e à Cosmos, se houver token; `produtos.ts:67,78`).
  - **Conflito:** a Política diz que os dados ficam no Supabase e na Vercel (`privacidade/page.tsx:19`).
  - **Avaliação:** o código de barras não é dado pessoal, mas a página manda atualizar a política e a versão dos termos
    quando muda com quem o app fala (`:8`). Decisão sua.

## 6. Onboarding por momento de vida (a sua proposta, detalhada)

**Hoje:** cadastro → criar família ou entrar com convite → "O que você quer organizar?", com os **4 módulos já
marcados** (`modulos/page.tsx:22`, `marcados = TODOS_OS_MODULOS`), então quem só toca em "Começar" fica com tudo → Início
com o cartão "Vamos começar" (3 links). Na branch, a barra ainda ignora a escolha (L3).

**Proposta:** trocar a tela de caixas por 3 perguntas curtas.

1. **"Em que momento vocês estão?"**
   - **Opções** (pode marcar mais de uma): Organizar as contas da casa · Vamos casar · Reforma ou mudança · Comprar
     imóvel · Viagem.
   - **Efeito:** cada resposta liga os módulos certos. As quatro últimas pedem só "para quando?" e criam o projeto pelo
     modelo que já existe (`lib/modelos.ts`: casamento, reforma, imóvel, viagem), com etapas e tarefas datadas.
2. **"Como vocês dividem as contas da casa?"**
   - **Opções:** Metade cada · Proporcional à renda (com o % de cada um) · Cada um paga o seu.
   - **Efeito:** grava a parte combinada da Divisão (`salvarPartes`), que hoje só se acha dentro da Divisão. Ela também
     alimenta a Sobra corrigida (E1).
3. **"Quais contas fixas vocês têm?"**
   - **Opções:** chips com aluguel, condomínio, luz, água, internet, celular e plano de saúde, cada um com o valor.
   - **Efeito:** viram fixos e entram sozinhos. Com M1 pronto, a pergunta inclui a renda do mês.

- **O que deixa de existir:** a tela de caixas no primeiro acesso, que passa a ser só o "Escolher módulos" do Mais, e o
  cartão "Vamos começar".
- **Esforço:** M, sem migração (os módulos ficam nos metadados da conta e o projeto sai do modelo existente). A
  pergunta da renda depende de M1.
- **Como saber se funcionou:** a Sobra aparece já no primeiro dia, sem a pessoa abrir o Planejar.

## 7. Ordem sugerida

1. **E4, E3, E2, E5 e E6 na branch**, todos P e um commit cada, depois o `revisor-seguranca` (são actions). São
   correções, não função nova: não esbarram na regra de entrada de fase.
2. **E1, a Sobra "sua parte"**, com o teste do exemplo.
3. **L3 e o onboarding por momento de vida.** Atacam o "mostra coisa demais" na entrada.
4. **L1, L2 e M3–M5**, conforme as decisões abaixo.
5. **M1 e M2** (migrações): pela regra do `CLAUDE.md`, depois que as duas pessoas estiverem usando.

## 8. Decisões para o Afonso

1. **Corrigir E1–E6 agora, na branch?** Recomendo sim: são números ou botões errados, e a branch é o que vai ao ar.
2. **Sobra "sua parte" ou "da casa"?** Recomendo "sua parte", com a parte combinada da Divisão. Ela funciona com renda
   privada, que é o padrão (D6).
3. **Casa, Casal e simuladores:** fora da barra e só para quem ligar (L3)? E os simuladores, cortar ou ligar a meta e
   projeto (M5)? Recomendo fora da barra já, e os simuladores esperam uso real antes de ganhar ligação.
4. **Onboarding:** aprova as 3 perguntas do §6?
