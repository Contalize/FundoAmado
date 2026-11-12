# FundoAmado — Auditoria de UX pelas 18 Leis (06/11/2026)

> **O que é:** o app (`web/`) lido de ponta a ponta contra a régua de `LEIS_UX.md` §1. Quatro instâncias do agente
> `avaliador-produto` (só leitura), cada uma com uma fatia: **registrar e importar**, **ver e planejar**,
> **projetos, mercado, conta e entrada**, **CSS global e acessibilidade**. Saíram 48 achados brutos; aqui estão
> **35, sem duplicatas** (`A01`–`A35`), ordenados por tema. Cada um cita a origem (`R`, `V`, `P`, `T` = relatório da
> frente) e o local (`arquivo:linha`).
> **Nada foi alterado no código.** Este documento é o insumo para o Afonso escolher o que corrigir.
> **Árvore lida:** a de 06/11/2026, com os arquivos ainda não versionados (inclui o trabalho em andamento).
>
> **Marcas:** **✔** conferido por mim no código depois do relatório do agente · sem marca = relatado pelo agente, que
> leu o `arquivo:linha` mas não foi relido · **(a ver)** só se confirma rodando o app.
> **Frequência (F):** D diária · S semanal · M mensal · R rara. **Gravidade (G):** A erro de dado, perda do digitado,
> ação sem volta ou número errado · M atrito claro · B polimento. **Prioridade = F × G** (D=4, S=3, M=2, R=1 ·
> A=3, M=2, B=1). **Esforço:** P ≤ ~1 h e 1–2 arquivos · M algumas horas, toca ação e tela · G desenho novo ou migration.
> Onde a pontuação engana, o texto diz (A09 e A11).

---

## 1. Resumo

- **O "durante" está bem resolvido; as pontas não.** Lançar, Mercado, Importar e a decisão de cotação do projeto
  são rápidos e bem pensados (sugestões pelo histórico, última forma usada, Salvar fixo, adição otimista no
  Mercado, prévia antes de escolher cotação, lote de importação desfazível, tom neutro, estados vazios que
  ensinam). Os defeitos estão **antes e depois**: falha de rede, fim de fluxo, desfazer, entrada do app.
- **Três famílias concentram o risco:** (1) **falha e fim de fluxo** (`A01`–`A05`): uma rede caída troca a página
  inteira e apaga o digitado; "Marcar pago" e "Excluir" não têm volta; o sucesso é mudo. (2) **Números que não
  fecham** (`A06`–`A08`): provisão "paga" infla a Sobra, Análises compara períodos diferentes, a importação
  duplica o que foi digitado à mão. (3) **Alvos de toque** que escaparam da varredura de 44 px (`A14`–`A16`).
- **Antes da Mariana entrar:** `A09` (cadastro: o botão grande cria uma família nova e quem erra não volta).
- **Antes de abrir ao público:** `A11` (privacidade e "meus dados" fora do caminho; já é bloqueio no roteiro, L1/L2).
- **Quase tudo é pequeno:** 25 dos 35 achados custam esforço P. Um lote quase só de CSS (§4, lote 1) resolve sete.

---

## 2. A régua preenchida

| Lei | Situação | O que sustenta | Achados |
|---|---|---|---|
| **L1** Hick | Parcial | Categoria: 6 atalhos + busca; forma = última usada; recomendada pré-marcada | `A31`, `A33` |
| **L2** Fitts | Parcial | 44–52 px nos controles centrais; folga de 8 px; Salvar fixo | `A14`, `A15`, `A16` |
| **L3** Jakob | Cumpre na estrutura | Barra convencional com "Mais"; teclados e `autoComplete` certos; erros sem culpa | `A09`, `A32` |
| **L4** Proximidade | Parcial | Orçamento e linha do Extrato bem espaçados | `A23`, `A26` |
| **L5** Semelhança | Parcial | Estado sempre com ícone e texto; cor nunca é o único sinal de pago | `A19`–`A22` |
| **L6** Conectividade | Cumpre | Um nível de cartão; Divisão no mesmo cartão | — |
| **L7** Miller | Cumpre | Nada a lembrar entre passos; parcelas ecoam valor e datas | `A26` |
| **L8** Doherty | Parcial | Esqueleto só após 0,3 s; otimista no Mercado; botão desabilita no toque | `A01`, `A02`, `A17` |
| **L9** Von Restorff | Parcial | Um só botão preenchido (o "+") | `A20`, `A24` |
| **L10** Posição serial | Em aberto | Barra Início · Extrato · + · módulo · Mais | `A25`, D1 |
| **L11** Pico-fim | **Falha** | Tom das mensagens é neutro e acionável | `A01`–`A05`, `A35` |
| **L12** Zeigarnik (progresso) | Parcial | Projeto e tarefas mostram progresso | `A33`, `A34` |
| **L13** Prägnanz | Cumpre | Gráfico em colunas, ≤ 2 séries, legenda, tabela para leitor de tela | `A35` |
| **L14** Tesler | Parcial | Sugestões, padrões, fixos que entram sozinhos | `A29`, `A31` |
| **L15** Postel | Parcial | Importador tolerante a OFX/CSV/cp1252 e a "1.234" | `A07`, `A28`, `A30`, `A32` |
| **L16** Parkinson | **Falha** | Nenhuma rotina declara tempo-alvo | — (ver §8) |
| **L17** Occam | Parcial | Conta com 1 nível; Sair à vista | `A23`, §7 |
| **L18** Pareto | Parcial | Categorias por frequência | `A11`, `A25` |

---

## 3. Fazer primeiro

| # | Achado | Leis | F×G | Esforço | ✔ |
|---|---|---|---|---|---|
| 1 | **A09** Cadastro: "Criar família" é o botão grande; quem cria por engano não entra mais | L1 L3 L14 L18 | R×A (**P0**) | P | ✔ |
| 2 | **A01** Falha de rede derruba a página e apaga o digitado | L11 L8 | D×A = 12 | P–M | ✔ |
| 3 | **A02** "Marcar pago" sem Desfazer nem aviso de sucesso | L8 L11 | D×A = 12 | M | ✔ |
| 4 | **A14** Menu "⋯" abre ~100 px fora da tela nas linhas pagas | L2 | S×A = 9 | P | ✔ |
| 5 | **A03** Excluir sem Desfazer e com confirmação genérica | L11 | S×A = 9 | P (texto) · G (Desfazer) | ✔ |
| 6 | **A19** Contraste de `--amber` (3,2:1) e `--casal` (3,8:1) em texto de 11–12 px | L5 | D×M = 8 | P (tokens) | ✔ |
| 7 | **A24** Início sem número-herói: a Sobra é o 3º de 4 indicadores iguais | L9 L18 | D×M = 8 | P | ✔ |
| 8 | **A25** "Contas fixas" aparece antes de "Vencimentos" | L10 L18 | D×M = 8 | P | |
| 9 | **A04** Fim de fluxo cai no lugar errado (mês, Divisão, projeto novo) | L11 | D×M = 8 | P–M | ✔ |
| 10 | **A15** ~21 `<summary>` com 15–17 px (Filtros, Nova tarefa, Editar…) | L2 | S×M = 6 | P (1 regra CSS) | ✔ |
| 11 | **A06** Provisão marcada "paga" sobe a Sobra sem virar lançamento | L11 L14 | M×A = 6 | P (texto) | ✔ |
| 12 | **A07** Importar duplica o que foi digitado à mão | L15 | M×A = 6 | M | ✔ |

**Por que A09 e A11 passam na frente da pontuação.** O app só tem 2 usuários e a Mariana ainda não entrou: o primeiro
acesso dela é o evento mais caro do app inteiro, mesmo sendo "raro" na tabela de frequência. `A11` é bloqueio de
abertura ao público já registrado em `NAVEGACAO_E_EXPERIENCIA.md` §8 (L1/L2).

---

## 4. Lotes de correção (independentes, em ordem sugerida)

1. **Quase só CSS** — `A14`, `A15`, `A16`, `A17`, `A18`, `A19`, `A13`. Sem lógica nova, alto ganho no iPhone. Sete
   correções pequenas em `globals.css` (o 11→12 px de `A19` e o `<label>` do checkbox de `A16` tocam alguns `.tsx`).
2. **Falha, sucesso e desfazer** — `A01`, `A05`, `A02`, `A03`, `A04`. Mexe em `ActionForm`, `ActionButton`,
   `PagarEmLote`, `Avisos` e duas actions. O Desfazer exige que o aviso aceite um botão de ação (hoje é só texto
   + fechar): é o único acréscimo de mecanismo.
3. **Números** — `A06`, `A08`, `A07`.
4. **Entrada** — `A09`, `A10`, `A12`; `A11` antes de abrir ao público.
5. **Início e Extrato** — `A24`, `A25`, `A27`, `A26`.
6. **Lançar e cor** — `A22`, `A28`–`A30`, `A20`, `A21`, `A23`.
7. **Projetos, Mercado, Tarefas** — `A31`–`A35`.

Depois de mexer em actions (lotes 2, 3, 4 e `?voltar=` do `A04`), rodar o subagente `revisor-seguranca`, como manda
o `CLAUDE.md`.

---

## 5. Todos os achados, por tema

### 5.1 Falha, fim de fluxo e desfazer (L11, L8)

**A01 · Falha de rede derruba a página e apaga o digitado** — L11 L8 · D×A · P–M · ✔ · `R1` `V1` `P1`
Onde: `components/ActionForm.tsx:20-25` e `ActionButton.tsx:19-24` (base de dezenas de formulários e botões),
`lancamentos/LancamentoForm.tsx:285-290`, `ImportarExtrato.tsx:125-136`, `LancamentoActions.tsx:36-39`,
`PagarEmLote.tsx:23-29`, `compras/ItemDaLista.tsx:18-32`, `AdicionarItem.tsx:27-41`, `projetos/EscolherCotacao.tsx:46-50`.
Fato: `await action()` roda dentro de `startTransition` sem `try/catch`. A doc do Next diz que erro não tratado ali sobe
ao error boundary (`node_modules/next/dist/docs/01-app/01-getting-started/10-error-handling.md:376`), e
`(app)/error.tsx` troca a página por "Não foi possível carregar esta página agora" (não diz se salvou). Formulário
desmonta com o digitado; na importação, perde a prévia. (a ver: modo avião.)
Correção: `try/catch` nos dois componentes-base e nos 6 pontos avulsos, com "Sem conexão. O que você digitou continua
aqui; toque em Salvar de novo." Usar a mesma cauda nos erros genéricos das actions.

**A02 · "Marcar pago" (1 toque e em lote) sem Desfazer e sem aviso de sucesso** — L8 L11 L2 · D×A · M · ✔ · `R3` `V5`
Onde: `lancamentos/actions.ts:304-324,348-360`, `LancamentoActions.tsx:34-40,95-106`, `PagarEmLote.tsx:23-33`,
`ConfirmButton.tsx:61-66`.
Fato: `pagar()` grava `data_pagamento = hoje` e `pago_por`, sobrescrevendo o vencimento; não há ação inversa (só editar
o lançamento à mão) nem mensagem de sucesso; o botão fica a 8 px de "Editar" e do "⋯". No lote o botão só esmaece. O
"Confirmar" do diálogo é sempre vermelho (`excluir`), até quando não exclui.
Correção: `pagar()` devolve os valores anteriores e o aviso de 7 s traz "Desfazer"; rótulo "Marcando…" enquanto pende;
"Confirmar" neutro quando a ação não é destrutiva.

**A03 · Excluir sem Desfazer e com confirmação genérica; "Só limpar" sem confirmar** — L11 L2 · S×A · P (texto) / G · ✔ · `R6` `P6`
Onde: `LancamentoActions.tsx:138-150`, `lancamentos/actions.ts:258-293`, `compras/page.tsx:284-298`, `compras/actions.ts:292-316`.
Fato: a confirmação é "Excluir este lançamento?", sem descrição, valor ou "parcela 3/12". A action apaga o comprovante
do Storage antes da linha e grava o "pulo" do fixo. `NAVEGACAO` §4.8 exige confirmar **e** desfazer; `MOTOR` R9 marca
"✗ desfazer". No Mercado, "Só limpar" fica ao lado de "Fechar compra" e tira o carrinho sem confirmar.
Correção: passar `descricao`, `valor` e parcela ao componente e citá-los na mensagem; `confirmMsg` no "Só limpar".
Desfazer real, restaurando do histórico da migration 0010, é G.

**A04 · Fim de fluxo cai no lugar errado** — L11 L14 · D×M · P–M · ✔ · `R2` `R12` `P9`
Onde: `lancamentos/actions.ts:164,230`, `lib/lancamentos.ts:42`, `transferencia-actions.ts:53`, `ImportarExtrato.tsx:169`,
`projetos/actions.ts:67-70,94`, `FormNovoProjeto.tsx:36`; `PainelDivisao.tsx:270-276`, `dashboard/page.tsx:849`.
Fato: todo fim de fluxo faz `redirect("/lancamentos")` sem mês: o parcelado grava a 1ª parcela no mês seguinte e o
retroativo cai em outro mês, então o Extrato do mês atual não muda e a pessoa pode salvar de novo. "Ver no Extrato" do
Importar abre o mês atual, não o do arquivo. Editar a partir da Divisão, do Início ou do Projeto sempre volta ao
Extrato. Criar projeto com modelo termina em `return OK`: o formulário esvazia e a confirmação "Montado com o
modelo… Desfazer" (`projetos/[id]/page.tsx:335-347`) existe, mas ninguém é levado até ela.
Correção: `redirect(`/lancamentos?mes=${m}&ano=${a}`)` com o mês da 1ª linha gravada; `?voltar=` lido por
`editarLancamento` (aceitar só caminho que comece com "/" e **não** com "//"); `redirect(`/projetos/${criado.id}`)`
no sucesso do projeto (a mesma action já faz isso na linha 81).

**A05 · Sucesso mudo e três nomes para a mesma ação** — L11 L3 L5 · D×M · P
Onde: `ActionButton.tsx:19-24`, `ActionForm.tsx:20-26`, `PagarEmLote.tsx:23-29`, `Avisos.tsx:28-39`,
`FixosSozinhos.tsx:23-36`, `dashboard/page.tsx:407-423,814,846-853`, `orcamento/page.tsx:339-356`.
Fato: `avisar` só dispara em erro. "Marcar pago", "Marcar as N atrasadas", "Lançar as N fixas" e "Salvar orçamento"
terminam sem confirmação; o Salvar do Orçamento fica no fim da lista, com os números que mudam fora da tela. O fixo que
entra sozinho não avisa; o Desfazer só existe no Início, por 7 dias, para "A Pagar" sem comprovante; o de débito
automático entra "Pago" sem etiqueta. O mesmo ato se chama "Desfazer", "pulada neste mês" e "Lançar mesmo assim".
Correção: prop `okMsg` nos três componentes ("Luz marcada como paga."); rótulo "Pular este mês"; repetir em Planejar ›
Fixos a nota que hoje só está no Início.

### 5.2 Números que não fecham (L11, Q5)

**A06 · Provisão marcada "paga" sobe a Sobra sem virar lançamento** — L11 L14 · M×A · P · ✔ · `V2`
Onde: `orcamento/actions.ts:536-548`, `dashboard/page.tsx:221-228`, `orcamento/page.tsx:549-553`.
Fato: `marcarProvisaoPaga` só troca `provisoes.status`; a Sobra subtrai apenas provisões `Pendente`. Ao marcar paga, a
Sobra sobe pelo valor enquanto Gasto e Extrato não registram nada; se o gasto já tinha sido lançado, a Sobra descontava
em dobro até marcar. A tela não explica.
Correção: texto no botão ou no indicador ("só tira da conta do mês; lance o gasto em Lançar") ou rótulo "Já lancei".
Abrir o Lançar já preenchido seria funcionalidade nova (decisão D10).

**A07 · Importar duplica o que foi digitado à mão** — L15 L7 · M×A · M · ✔ · `R5`
Onde: `lancamentos/importar-actions.ts:34-47,136`, `PainelDivisao.tsx:293-296`, `ImportarExtrato.tsx:209-213`.
Fato: "já importado" só compara `import_chave` de lotes do próprio usuário. O que foi digitado e depois importado do
banco entra em dobro, e a prévia não avisa; a Divisão e a introdução mandam a pessoa lembrar ("desmarque", "importem
só uma vez"). Falha o critério "sem duplicar" da fase I1 (`NAVEGACAO` §8).
Correção: na mesma consulta, devolver (data, valor, tipo) dos lançamentos do período sem `import_chave`; a prévia
marca "possível duplicata (já lançado)" e a linha vem desmarcada.

**A08 · Análises compara períodos diferentes** — L11 L5 · S×M · P · ✔ · `V6`
Onde: `lancamentos/analises/page.tsx:139-150,186-193`, `lib/analises.ts:94-103`.
Fato: no mês em curso, "Gasto de novembro" é o mês inteiro (inclui datas futuras); a frase "12% a mais … até o dia 6
(R$ 800)" compara só até o dia 6 e imprime só o valor anterior. R$ 4.200 ao lado de R$ 800 não fecha com 12%. O Início
faz certo (`lib/inicio.ts:24-40`). As categorias são links sem seta nem altura mínima.
Correção: imprimir também `fmtBRL(r.comparavel.atual)` na frase; `ArrowRight` nas linhas.

### 5.3 Entrada, privacidade e primeiro uso

**A09 · Cadastro: criar família por engano não tem volta** — L1 L3 L14 L18 · R×A (**P0**) · P · ✔ · `P3`
Onde: `onboarding/OnboardingForm.tsx:10,21-25,116-126`, `globals.css:349-374`, `onboarding/actions.ts:21`,
`supabase/migrations/0006_convites.sql:103`.
Fato: todo cadastro cai em "Criar minha família" (modo padrão); entrar com convite é o link `.login-switch-link`,
12,5 px, abaixo do botão grande. `accept_invite` recusa quem já tem família (migration 0006:103) e não existe função
de sair (busca por `leave_*`, `sair_*`, `remove_member` em `web/` sem resultado). Metade dos cadastros de um app de
casal chega por convite.
Correção: duas opções iguais de 48 px no topo do cartão ("Criar família" | "Tenho um convite"), com `.chips` e
`aria-pressed`, como em `FormNovoProjeto.tsx:42-53`.

**A10 · Login, cadastro, onboarding e conta apagam o digitado ao errar** — L11 L15 · R×M · M · ✔ · `P2`
Onde: `auth/AuthCard.tsx:16`, `(auth)/login/LoginForm.tsx:27`, `(auth)/cadastro/page.tsx:36-73`,
`onboarding/OnboardingForm.tsx:28,71`, `conta/ContaForms.tsx:16,44`, `(auth)/esqueci-senha/page.tsx:31-35`.
Fato: `<form action={useActionState}>` é resetado pelo React 19 ao fim da ação, mesmo com erro (o `LancamentoForm.tsx:104`
já contorna isso com `onSubmit`). "E-mail ou senha inválidos" apaga o e-mail; "As senhas não coincidem" apaga nome,
e-mail, senhas e os 2 aceites; "Convite inválido" apaga o código de 12 caracteres.
Correção: a action devolve `{error, email, displayName, familyName, code}` e o campo usa `defaultValue`
(`CampoEmail` já aceita); as senhas seguem limpas.

**A11 · Privacidade e "meus dados" fora do caminho** — L18 L3 · R×A (**bloqueia abrir ao público**) · P · ✔ · `P4`
Onde: `conta/page.tsx:31-49`, `mais/page.tsx:46-47`, `privacidade/page.tsx:121-124`, `conta/historico/page.tsx:68`.
Fato: o item se chama "Conta, família e privacidade", mas a página Conta não tem Privacidade nem Termos (`/privacidade`
só é linkada no cadastro). A política manda pedir exclusão por e-mail e baixar a cópia em Histórico: logado, não há
caminho até o e-mail, e "exportar" está dentro de "Histórico de alterações". A troca de senha (3 campos) vem antes
dos links usados mais vezes.
Correção: uma `link-linha` "Privacidade e seus dados" › `/privacidade`; mover o cartão de links acima de `<FormSenha />`.

**A12 · Convite: "Copiar código" some e o código não tem grupos** — L14 L7 L15 · R×M · P · (a ver) · `P10` `T`
Onde: `convite-actions.ts:19`, `convites/page.tsx:77,94-105,125-133`, `InviteCard.tsx:44-50`, `OnboardingForm.tsx:92-101`.
Fato: ao gerar o convite, o cartão (e o único "Copiar código") some; sobra o código de 12 caracteres sem grupos e
"Revogar". O campo do código não desliga `autoCapitalize`, `autoCorrect` nem `spellCheck`.
Correção: "Copiar" também no convite pendente; exibir em 3 blocos de 4 e aceitar espaço/hífen em `entrarComConvite`
(a RPC exige 12 caracteres).

**A13 · Cadastro e onboarding podem não rolar com o teclado aberto** — L8 L2 · R×M · P · (a ver) · `T10`
Onde: `globals.css:311-319`, `auth/AuthCard.tsx:14`, `onboarding/OnboardingForm.tsx:18`.
Fato: `.login-screen` é `position:fixed; inset:0; align-items:center` sem `overflow`; o cartão do cadastro tem ≈640 px.
Correção: `.login-screen{overflow-y:auto}` e `.login-card{margin:auto}`.

### 5.4 Alvos de toque e estados (L2, L8)

**A14 · Menu "⋯" abre ~100 px fora da tela nas linhas pagas** — L2 L11 · S×A · P · ✔ · `R4` `T1`
Onde: `globals.css:962-969,1463-1468,1688-1691,2036-2057`, `LancamentoActions.tsx:108-152`.
Fato: no celular `.row-actions` é flex alinhado à esquerda e os botões fora de "Marcar pago" têm 44 px. Numa linha Paga
há só [Editar][⋯] (⋯ termina em x≈96 dentro da linha, ≈127 na tela). O painel é `position:absolute; right:0;
min-width:230px` ancorado ao ⋯ e vai de x≈-103 a 127: ícones e o começo dos rótulos ficam fora da tela. "Repetir
lançamento" e "Excluir lançamento" terminam igual no pedaço visível ("…lançamento"). Em linha "A pagar" o ⋯ fica mais à
direita e cabe. A geometria foi calculada do CSS; (a ver) no iPhone.
Correção: abaixo de 1024 px, `.menu-mais{position:static}` e `.row-actions{position:relative}` com
`.menu-mais-painel{left:0;right:auto;max-width:100%}`; fechar o menu ao confirmar Excluir/Remover.

**A15 · ~21 `<summary>` com 15–17 px de altura** — L2 L18 · S×M · P · ✔ · `T2` `P5` `R11`
Onde: `lancamentos/page.tsx:202` ("Filtros"), `tarefas/page.tsx:127,197`, `EditarRecorrente.tsx:17`, `EditarProvisao.tsx:15`,
`projetos/[id]/page.tsx:364,402,478,567,701`, `compras/page.tsx:321,346,351`, `AdicionarItem.tsx:123,166`, `globals.css:2130`.
Fato: 21 `<summary>` (contagem por linha; a frente de CSS contou 23) com `style` inline e sem altura mínima: alturas de
≈15 a 17 px, abaixo dos 24 px do WCAG 2.5.8 (AA) e dos 44 px do projeto. Abrem "Nova tarefa", "Nova lista", "Novo
projeto", "Editar projeto", "Opções › Excluir". A varredura anterior cobriu `.ver-mais summary`, não estes.
Correção: uma regra global `summary{min-height:44px;padding-block:13px}` (o cartão fechado cresce ≈26 px) e tirar o
`style` inline repetido.

**A16 · Outros alvos pequenos ou colados** — L2 · M×M · P · `T3` `R`
Onde: `globals.css:2406-2412` + `LinhaDaPrevia.tsx:21-28`; `globals.css:355-374` + `LoginForm.tsx:41`, `OnboardingForm.tsx:118`;
`globals.css:1532` + `conta/contas/page.tsx:158`; `globals.css:1588`; `globals.css:2058-2065`.
Fato: o checkbox da prévia da importação tem 22×22 px, não está num `<label>` e é o único modo de desmarcar uma
linha ✔; "Esqueci minha senha" e `.login-switch-link` têm ≈15 px; `.lote` não tem `gap` ("Arquivar" e "Excluir" colados);
`.list-side` tem 6 px entre "Marcar pago" e "Desfazer"; os itens do menu ⋯ têm 0 px entre si, com "Excluir" colado em
"Anexar/Remover comprovante".
Correção: `<label>` de 44 px no checkbox; `.login-switch a,.login-switch-link{display:inline-flex;min-height:44px;align-items:center}`;
`.lote,.list-side{gap:8px}`; 4 px entre `.menu-item`.

**A17 · Sem sinal ao tocar, botão desabilitado ilegível, hover que cola no iOS** — L8 · D×M · P · `T4`
Onde: `globals.css:65,176-190,1152,1630,1763,2058,555-560` e `:hover` em 361, 527, 549, 817, 1295, 2076, 2254.
Fato: o realce nativo do toque está desligado (linha 65 ✔) e não há `:active` em `.tab-item`, `.plan-pill`,
`.card-link`, `.link-linha`, `.menu-item`: tocar numa aba não dá sinal até a rota chegar (o esqueleto só entra após
300 ms). `.btn-submit:disabled` a 38% deixa o "Salvando…" a ≈1,7:1. Os 7 `:hover` estão fora de `@media (hover:hover)`
e colam no iOS (o da linha 2254 deixa o ⋯ vermelho).
Correção: `.tab-item:active,.plan-pill:active,.card-link:active,.link-linha:active,.menu-item:active{opacity:.6}`;
disabled a .6; `:hover` dentro de `@media (hover:hover)`.

**A18 · Não existe `:focus-visible`** — L8 · D×B (teclado) · P · ✔ · `T11`
Onde: `globals.css:492,501-504,1146-1151,90`.
Fato: só há `.form-control:focus` (anel de 3 px a 20%, ≈1,3:1 sobre branco, e borda que muda de 3,5:1 para 5,3:1) e
`:focus-within` em `.importar-arquivo`. Os demais controles usam o anel padrão, não os "3 px" de `NAVEGACAO` §5, e
`.plan-pill-bar{overflow-x:auto}` e `.card{overflow:hidden}` podem cortá-lo.
Correção: `:focus-visible{outline:3px solid var(--teal-dk);outline-offset:2px}`.

### 5.5 Cor, significado e consistência (L5, L9)

**A19 · Contraste baixo em texto de estado** — L5 · D×M · P · ✔ · `T5`
Onde: `globals.css:27-28,341-348,497-500,996-1000`, `orcamento/page.tsx:333-340,537-543`, `convites/page.tsx:13-14,116`,
`tarefas/page.tsx:23,64`, `ContaForms.tsx:33`.
Fato (razões recalculadas por mim com a fórmula do WCAG): `--amber #d97706` **3,19:1** e `--casal #059669` **3,77:1** sobre
branco, usados como **texto** de estado em 11–12,5 px (9 usos de 11 px, abaixo do mínimo de 12 do §5); "Excluir"
vermelho sobre fundo rosado **4,19:1**; `.login-error` ≈4,2:1; placeholder ≈4,3:1. O texto secundário (`--ink-3`) está bem:
7,06:1.
Correção: `--casal:#047857` (5,5), `--amber:#b45309` (5,0), `#b91c1c` em `.login-error` e `.excluir`; placeholder
`opacity:1;color:var(--nav-idle)` (5,5); 11→12 px.

**A20 · O verde de "pago" virou cor de ação genérica** — L5 L9 · D×M · M · `T6` `V9`
Onde: `globals.css:991-995,1338-1342`, `LancamentoForm.tsx:318`, `lancamentos/page.tsx:304,312`, `projetos/[id]/page.tsx:549`, `LinhaCadastro.tsx:44`.
Fato: `.row-action-btn.pago` tem ≈25 usos e só ≈5 são pagamento (dashboard, `PagarEmLote`, `LancamentoActions`,
`PainelDeDecisao`, orçamento). O resto é "Preencher", "Salvar", "Atualizar %", "Limpar filtros", "+ Novo lançamento". O
"✓ Pago" verde em quase toda linha dilui a exceção. O Início já separou isso com `.inicio-botao` ("Ação, não estado pago").
Correção: renomear `.inicio-botao` para `.destaque` e trocar nos ≈20 usos genéricos.

**A21 · Vermelho com três significados; estouro de orçamento só por cor** — L5 L9 L11 · M×M · P · `V8` `T8` `P12`
Onde: `orcamento/page.tsx:128,147-160`, `globals.css:867-869`, `compras/page.tsx:77,92`, `projetos/[id]/page.tsx:775`,
`tarefas/page.tsx:22,66,83-84`, `projetos/Progresso.tsx:10`.
Fato: o vermelho marca "estourou o orçamento" (KPI de 26 px/800, valor e barra, mesmo texto "R$ x de R$ y"), despesa de
projeto, prioridade Alta e "Atrasada" em Tarefas, enquanto `PainelDeDecisao.tsx:129` diz "sem pintar de vermelho, Ψ8" e
o §5 reserva o vermelho a atraso/erro. O Início trata o mesmo atraso em tom neutro ("era para 05/11").
Correção: texto neutro "R$ X acima do teto" ao lado do valor e sem vermelho no KPI; em Tarefas, "era para dd/mm" sem cor e
prioridade só em texto; `Progresso` sem o vermelho de alerta.

**A22 · Botões de escolha do Lançar sem `aria-pressed`; "selecionado" com 3 aparências** — L5 · D×M · P · `T7` `R`
Onde: `LancamentoForm.tsx:327-341,403-416,616-629` (compare `lancamentos/Chips.tsx:25`), `globals.css:405,661-679`.
Fato: os 6 botões (Despesa/Receita, Eu/Família, Pago/A pagar) não têm `aria-pressed` e os `div` não têm `role` nem
rótulo; "selecionado" aparece em azul, verde e marrom; `active-afonso` pinta o "eu" de azul-Afonso também para a
Mariana, e `--mariana` não é usado em lugar nenhum.
Correção: `aria-pressed={…}` nos 6 e `role="group" aria-label` nos 3 `div`; uma só aparência de "selecionado".

**A23 · Planejar e outras telas refazem a lista com `style` inline** — L4 L5 · S×B · M · `V9` `V10` `T9`
Onde: 227 `style={{` em 34 arquivos (`projetos/[id]/page.tsx` 53, `orcamento/page.tsx` 33); `orcamento/page.tsx:313-347,521-545`,
`tarefas/page.tsx:43-70`, `convites/page.tsx:92-123`, `projetos/page.tsx:68-86`.
Fato: Fixos, Provisões, Tarefas, Convites, Projetos e Etapas refazem título, meta, valor e status com `style`
(14/12/15/11 px) em vez de `.list-title`, `.list-meta`, `.list-amount`, `.status`. No CSS, 74 de 260 declarações de
espaço usam 6/10/14/18 px; 33 de ≈91 tamanhos de fonte estão fora da escala (13 px × 24). O Planejar ficou fora da rodada
visual de 04/11.
Correção: primeiro 11→12 nos 9 pontos; depois trocar o miolo pelas classes (isso resolve também `A15` e parte de `A19`).

### 5.6 Hierarquia do Início e do Extrato (L9, L10, L18, L4)

**A24 · Início sem número-herói** — L9 L10 L18 · D×M · P · ✔ · `V4`
Onde: `dashboard/page.tsx:506-577`, `globals.css:1270-1286,1298-1305,1412`.
Fato: os 4 indicadores (Gasto até hoje · Vence em 7 dias · **Sobra do mês** · Meta ou Tarefas) usam a mesma classe
`.inicio-ind-valor` (20 px; 24 no desktop). A Sobra é o 3º e só se distingue por ficar verde quando ≥ 0, apesar de
`MOTOR` §6.1 e `LEIS_UX` L9 a pedirem como número-herói.
Correção: Sobra como 1º item, `grid-column: 1 / -1` e fonte maior só nele.

**A25 · "Contas fixas" antes de "Vencimentos"** — L18 L9 L10 · D×M · P · (a ver a dobra) · `V3`
Onde: `dashboard/page.tsx:801-842` (Contas fixas) antes de `855-881` (Vencimentos); regra em `:359`; `lib/fixos.ts:23-26`.
Fato: `fixasPendentes` inclui todo fixo ativo sem lançamento no mês, inclusive os que só entram sozinhos 7 dias antes do
vencimento (um fixo do dia 25 fica "pendente" até o dia 18). O cartão (4 linhas, nota de 2 linhas, botão) vem antes de
"Marcar pago" e descreve o que o app fará sozinho.
Correção: trocar a ordem dos dois blocos; opcional, listar ali só fixo com vencimento < hoje.

**A26 · Início: grupos só pela ordem e listas sem "ver mais"** — L4 L6 L17 · D×B · P · `V10`
Onde: `globals.css:88,1370-1388`, `dashboard/page.tsx:889,1020,823`.
Fato: todo cartão tem `margin-bottom:12px` e o Início não usa `.section-title`, então os grupos (agir, planos, análise)
só existem pela ordem. "Tarefas a fazer" lista até 10 linhas e "Saldos" todas, sem "ver mais". "e mais N fixa(s)" parece
link e não é.
Correção: +12 px de `margin-top` em `.inicio-planos` e `.inicio-analise`; `slice(0, 4)` + link nos dois cartões; "e mais N" como link para Planejar › Fixos.

**A27 · Extrato: lista plana e busca escondida** — L4 L6 L1 L2 · S×M · M · ✔ (busca) · `R10` `R11`
Onde: `lancamentos/page.tsx:166,201-205,317`.
Fato: a lista não tem cabeçalho nem total por dia (`NAVEGACAO` §3.2 diz "agrupada por dia"), e a data (13 px cinza, com ano)
fica dentro da meta; cada linha tem 3 linhas de texto, valor, status e 1 a 3 botões. Achar um lançamento exige abrir um
`<details>` fechado ("Filtros", `style` inline, ≈20 px), digitar e tocar "Aplicar", que recarrega a página.
Correção: inserir `<div className="dia-titulo">dd/mm · total</div>` quando `l.data` muda e tirar a data da meta;
`<input type="search" name="q">` fora do `<details>`, num `<form method="get">`.

### 5.7 Lançar e campos (L14, L15, L1)

**A28 · Valor é `type="number"`** — L15 L3 · D×M · M · (a ver) · ✔ (campo) · `R9`
Onde: `LancamentoForm.tsx:349-362`, `lib/form.ts:6`.
Fato: o valor é `type="number"` lido com `Number()`: não há `parseNumeroBR` nem eco "Entendi R$ …"; `step=0.01` barra 3
casas com balão nativo; colar "R$ 1.234,56" tende a ser recusado; "1.234" depende do aparelho, enquanto no Atalho rápido
e no Importar já vira milhar. Há **quatro** leitores de dinheiro: `numero()`, `parseValorTextoLivre`, `parseNumeroBR`
e `lerValor`.
Correção: `type="text" inputMode="decimal"`, `parseNumeroBR` no cliente e em `numero()` (servidor) e um `form-hint`
"Entendi R$ 1.234,00". Unificar os leitores.

**A29 · "De quem é" abre sempre em "eu"** — L14 L1 · D×M · P · ✔ · decisão D6 · `R7`
Onde: `LancamentoForm.tsx:109` (compare 119-126 e 233-244), `lancamentos/divisao/page.tsx:66`.
Fato: forma e categoria vêm do histórico, mas `respType` abre em `member` quando não há lançamento-base nem `inicial`
(`base?.resp_type ?? (inicial ? "casal" : "member")`). Gasto do casal custa +1
toque por lançamento e, se esquecido, fica fora da Divisão (só soma `resp_type=casal`) sem aviso.
Correção possível: guardar o último `respType` em `localStorage`, como já se faz com a forma. **Cuidado:** hoje o
padrão é o seguro (privado); lembrar a última escolha pode expor como do casal um gasto pessoal.

**A30 · A busca de categoria não ignora acento** — L15 L1 · S×M · P · ✔ · `R8`
Onde: `lancamentos/CategoriaPicker.tsx:36-39`.
Fato: `c.nome.toLowerCase().includes(termo)`: "agua", "saude" e "farmacia" dão "Nenhuma categoria encontrada". O filtro do
Extrato já ignora acento (`lancamentos/page.tsx:102,111`).
Correção: `normalizarDescricao(c.nome).includes(normalizarDescricao(busca))` (`lib/lancamentos.ts:109`).

### 5.8 Projetos, Mercado, Tarefas (L1, L14, L12, L11)

**A31 · "Nova tarefa" abre 7 campos no mesmo nível** — L1 L14 L3 · S×M · P · `P7`
Onde: `tarefas/page.tsx:196-210`, `tarefas/TarefaCampos.tsx:27-112`.
Fato: título, descrição, prazo, prioridade, escopo, atribuído, projeto; só o título é obrigatório e o Salvar fica no
fim. "Atribuído a (só se for de todos)" aparece com escopo "Só eu"; "Escopo" aqui é "Responsável" em `EscopoField.tsx:7`.
Correção: título e prazo à vista, o resto num `<details>` "Mais detalhes"; trocar o select por `<EscopoField>`.

**A32 · Item da cotação é texto livre e agrupa pelo texto exato** — L14 L15 L3 · S×M · P · `P8`
Onde: `projetos/[id]/page.tsx:57,222-226,615,707-714`, `lib/projetos.ts:306`, `migrations/0021_cotacao_vira_gasto.sql:144,162`.
Fato: o grupo é `lower(btrim)` (acento conta): "Mármore" e "Marmore" viram dois cartões, cada um com "Escolher", e o "Para
decidir" (exige 2+ no mesmo item) não aparece; dá para contratar os dois. A aba se chama "Fornecedores" e o conteúdo é
"cotações".
Correção: `<datalist>` com os itens já cotados em "Item cotado" (padrão de `LancamentoForm.tsx:570`); renomear a aba.

**A33 · Estado vazio com texto e sem botão** — L11 L1 · S×B · P · `P11`
Onde: `projetos/page.tsx:134-137,160`, `tarefas/page.tsx:196,212-217`, `projetos/[id]/page.tsx:511-514,566,606-610,700`.
Fato: `NAVEGACAO` §4.6 pede "texto + um botão"; aqui o texto vem sozinho e o próximo passo é o `<summary>` fechado.
Tarefas usa emoji de check no lugar de lucide.
Correção: `open={lista.length === 0}` nesses `<details>` (padrão já em `contas/page.tsx:52`); ícone lucide.

**A34 · Meta sem "faltam R$ X" e sem marcos** — L12 · M×B · P · `V11`
Onde: `lib/metas.ts:36-40`, `planejamento/AbaMetas.tsx:54-68`.
Fato: o cartão mostra % e "Guarde R$ X por mês, por N meses", mas "faltam R$ X" só aparece no Início e na meta vencida; não
há marcos 25/50/75 (Ψ7). O guardado é digitado à mão (R11, já conhecido).
Correção: a frase passa a "Faltam R$ X: guarde …" em `metas.ts:39`.

**A35 · Página de erro e mensagens genéricas** — L11 L13 · R×B · P · `V12`
Onde: `(app)/error.tsx:14`, `lib/actions.ts:12` (+ ≈9 literais iguais), `Avisos.tsx:7`.
Fato: a página de erro usa o emoji ⚠️ de 54 px (`NAVEGACAO` §5: emoji só em conteúdo do usuário) e não diz que os dados
estão salvos; "Sessão inválida." não diz o que fazer; o aviso de erro some sozinho em 7 s.
Correção: ícone lucide + "Seus dados continuam salvos."; "Sua sessão expirou. Entre de novo."; erro sem expirar.

---

## 6. Para ver rodando

1. **iPhone 390 px:** tocar o "⋯" numa linha Paga e numa "A pagar" (`A14`).
2. **Modo avião:** Salvar lançamento, Marcar pago, Salvar orçamento, adicionar e tocar item no Mercado (`A01`).
3. **Valor:** colar "R$ 1.234,56" e digitar "1.234" com o teclado pt-BR (`A28`).
4. **Tempo (4G):** de "Marcar pago" até a linha mudar (alvo ≈ 0,4 s); "Marcar todas" com ≈20 linhas; INP (`A02`, `A17`).
5. **DevTools:** altura dos `<summary>` e dos links do login (`A15`, `A16`).
6. **360 px:** as 4 pílulas de Extrato/Análises (`flex:1; nowrap`, ≈363 px de mínimos) rolam na horizontal e cortam "Importar"?
7. **Cadastro e onboarding** com teclado aberto e iPhone SE (`A13`).
8. **Importar** 500–1000 linhas: passa de 10 s? O botão sticky fica acima da barra de baixo?
9. **Início a 360–375 px:** a linha "Fixo novo" com [valor][Marcar pago][Desfazer] a 6 px de gap quebra?
10. **Teste dos 5 s no Início:** "o que você faria primeiro?" (`A24`).
11. **Uma mão:** Editar · Marcar pago · ⋯ a 8 px e, no Mercado, linha e ⋯ encostados (toques errados em 5 min).
12. **Orçamento:** altura real da página e onde cai o "Salvar"; `GraficoMeses` com "12,5 mil" em colunas de ≈43–48 px.
13. **PWA instalada no iPhone:** `TelaAcesa`; vírgula decimal nos `type=number`; zoom de 200%.

---

## 7. Enxugamento

1. **Quatro leitores de dinheiro** (`numero()`, `parseValorTextoLivre`, `parseNumeroBR`, `lerValor`) → um (`parseNumeroBR`). Resolve `A28`.
2. **≈21 `<summary style={{…}}>` iguais** → uma regra CSS (resolve `A15`).
3. **Tokens e regras mortos:** `--afonso`, `--afonso-bg`, `--mariana`, `--mariana-bg`, `--purple` (0 usos); `var(--teal-lt, …)`
   aponta para token inexistente; `--grey` = `--ink-3`; `.input-value` declarado duas vezes (562 e 572); `.content:has(.dash-grid)`
   repete o padrão da linha 1061.
4. **Código sem uso:** `aPagarItems` (`dashboard/page.tsx:300`) só alimenta `aVencer` (`lib/vencimentos.ts:15`), que o Início
   descarta; `lista.filter(Despesa)` (`:357`) repete `despesas` (`:295`); `_prevState` e `initialState` vestigiais
   (`lancamentos/actions.ts:83-86,168-172`; `LancamentoForm.tsx:61,286`), pois o formulário não usa mais `useActionState`.
5. **Duplicatas de função no CSS:** link teal 14/600 de 44 px em `.card-link`, `.voltar`, `.ver-mais summary`,
   `.inicio-discreto a`; `.tag-atrasada` e `.tag-novo` repetem 7 de 8 declarações; `.kpi` ≈ `.card`; 3 botões "fechar".
   Variantes contadas: 4 famílias de botão, 3 de chip/pílula (uma é navegação com cara de filtro), 5 de cartão, 5 de linha clicável.
6. **Números duplicados no Início:** Meta (indicador `:556` e cartão `:965`), Tarefas (`:565` e `:883`) e a nota dos fixos
   (`:650-653`). "Por categoria" e "Por responsável" (`:730-795`) não levam a lugar nenhum e já existem em Análises e
   Divisão (decisão D8).
7. **Pedidos repetidos no Lançar:** "Conta (opcional)" em chips e "Cartão / banco (opcional)" em texto pedem a mesma
   coisa; antes de tirar um, preservar o valor, pois a action grava `null` se o campo faltar (`actions.ts:121,213`).
8. **Trabalho em andamento não ligado:** `compras/LeitorCupom.tsx` (179 linhas) e `lib/cupom.ts` (186) ✔ não são importados
   por nenhuma tela (os arquivos ainda não estão versionados). **Não apagar**: decidir ligar (D7). Antes de ligar: as 12
   variáveis `--color-*` não existem no CSS (caem em indigo/slate, fora da paleta); o X de fechar tem ≈30×20 px; o
   campo tem `fontSize:13` (o iOS dá zoom ao focar); o sucesso (#10b981) tem 2,5:1 e o erro (#ef4444) 3,8:1, e o erro
   não tem `role="alert"`; o `obs` não é lido por `lancamentos/novo/page.tsx:16-19`.

---

## 8. Decisões para o Afonso

- **D1 · Ordem do menu (L10, L18).** Fatos levantados em `TabBar.tsx:66-102`: sem módulos, a barra é Início · Extrato · + ·
  Mais; com 1, entra o módulo; com 2 a 4, **só o primeiro** (ordem fixa Planejar → Projetos → Tarefas → Mercado) fica na barra
  e os demais viram cartões em "Mais". Quem usa Planejar e Mercado tem o Mercado, que se usa dentro do supermercado,
  dentro do "Mais". Seguir a frequência de uso real? No celular, dentro de um módulo que está no "Mais", o "Mais" fica
  marcado só por classe, sem `aria-current`. O logo abre `/dashboard` sem mês.
- **D6 · Padrão de "De quem é" (`A29`).** Manter "eu" (privado, seguro) ou lembrar a última escolha (menos um toque, mais
  risco de expor um gasto pessoal)?
- **D7 · `LeitorCupom` e `cupom.ts` (`§7.8`).** Ligar ou pausar? Se ligar, os seis ajustes listados.
- **D8 · "Por categoria" e "Por responsável" no Início (`§7.6`).** Tirar, já que existem em Análises e Divisão (L17)?
- **D9 · Mecanismo de Desfazer (`A02`, `A03`).** Aceitar que o aviso passe a ter um botão de ação (hoje só texto + fechar)?
  É o único acréscimo de mecanismo desta lista.
- **D10 · Provisão paga (`A06`).** Só esclarecer o texto, ou abrir o Lançar já preenchido ao marcar paga (funcionalidade nova)?
- **D4 (de `LEIS_UX` §7) · Orçamento de resposta.** A auditoria mostra onde aplicá-lo: `A01`, `A02`, `A17`. Adotar 0,1 / ≈0,4 / 1 / 10 s
  como critério de aceite das telas quentes?
- **D2, D3 e D5 (de `LEIS_UX` §7)** seguem em aberto e a auditoria não os resolveu: rascunho de lançamento retomável,
  como medir o uso (necessário para aplicar L18 com dados) e a régua como rotina de revisão.
- **L16 (Parkinson).** Nenhuma rotina declara tempo-alvo. Só vale declarar em "Importar extrato" (< 2 min) e no futuro
  "Fechar o mês"; não é achado de código.

---

## 9. Como foi feita e limites

- **Método.** Cada frente leu `LEIS_UX.md` (inclusive as correções do §2), as decisões de `NAVEGACAO_E_EXPERIENCIA.md` e
  `MOTOR_E_PSICOLOGIA.md`, e o código da fatia. Cada achado exige `arquivo:linha` lido e um fato observável. Contrastes
  calculados pela fórmula do WCAG; repeti todos os de `A19` e `A18` (`--amber`, `--casal`, "Excluir", erro do login,
  placeholder, anel de foco, `--ink-3`, `--teal-dk`) e bateram.
- **O que eu conferi (✔)** foi o de maior peso: o padrão sem `try/catch` e a regra do Next sobre `startTransition`
  (`A01`); `pagar()` e o botão "Confirmar" (`A02`); a geometria do menu "⋯" (`A14`); o `redirect` sem mês, a ação
  `marcarProvisaoPaga` e a consulta da Sobra, a consulta de duplicatas da importação, o texto de Análises, o formulário de
  onboarding e a ausência de função de sair, a página Conta, o `type="number"` do valor, o padrão de "De quem é", a busca
  de categoria, o `<details>` de filtros, a contagem de `<summary>`, a ausência de `:focus-visible` e os contrastes.
  O resto vem do relatório do agente.
- **Limites.** Auditoria **estática**: tamanhos renderizados, rede, animação e teclado só se confirmam rodando (§6).
  Nenhuma tela foi aberta num aparelho. As frentes se sobrepõem de propósito em alvos de toque e em falha de rede; as
  duplicatas foram fundidas aqui.
- **Nota de doc.** `NAVEGACAO_E_EXPERIENCIA.md` §5 e o comentário de `globals.css:46` falam em "índigo", mas
  `--teal-dk` é `#8f5f5a` (rosé). O doc está defasado; não alterei.
- **Correções aplicadas em 06/11/2026** (typecheck, lint e testes passam; **não** abertas num aparelho):
  - `A09` feito: `OnboardingForm.tsx` abre sem modo escolhido, com "Criar família" e "Tenho um convite" como chips
    iguais de 44 px; o formulário só aparece depois da escolha.
  - `A01` feito, exceto as ações de comprovante da linha do Extrato: `lib/chamar-action.ts` (`chamarAction`) transforma
    rede caída em "Sem conexão. Confira se foi salvo antes de tentar de novo." e repassa o `redirect()` com
    `unstable_rethrow` (no cliente o Next **rejeita** a promessa da action ao redirecionar, então um `catch` simples
    quebraria o Salvar). Aplicado em `ActionForm`, `ActionButton`, `LancamentoForm`, `LancamentoActions`, `PagarEmLote`,
    `ImportarExtrato`, `ItemDaLista`, `AdicionarItem` e `EscolherCotacao`. A mensagem não diz "nada foi salvo" porque a ação
    pode ter chegado ao servidor sem a resposta voltar.
  - `A02` feito: "Marcar pago" (1 toque, lote, Início e painel do projeto) mostra aviso de 7 s com **Desfazer**, que
    devolve a conta a "A Pagar" com a data e o pagador de antes (`desfazerPagamentos`, `lib/pagamento.ts`, aviso com
    botão de ação). O "Confirmar" do lote deixou de ser vermelho.
  - `A03` **parcial**: a confirmação de excluir agora diz descrição, valor e data. Desfazer a exclusão continua G.
  - `A14` feito pelo CSS (`globals.css`, perto de `.menu-item`): abaixo de 1024 px o painel do "⋯" ancora na linha de
    ações inteira. Confirmar no iPhone, em linha Paga e em linha "A pagar".
  - Revisão de segurança (`revisor-seguranca`) do Desfazer: corrigidos a corrida (o Desfazer só inclui o que **este** toque
    pagou), a reabertura de pagamento antigo (só reabre o pago hoje), o ano fora de 2000–2100, o falso "desfeito" com zero
    linhas, o lote que falha no meio (devolve o que já foi pago) e o `console.error` no `chamarAction`. Pendente de
    conferir no banco real: que a política de `lancamentos`, os triggers e as FKs/checks das migrations 0010, 0018 e 0020
    estão ativos (o SQL foi colado à mão).
  - `A04` feito (701 testes): salvar, editar e transferir levam ao Extrato do **mês da data** (`extratoDoMes` em
    `lib/periodo.ts`; na compra parcelada, o mês da 1ª parcela); "Ver no Extrato" do Importar abre o mês do arquivo; criar projeto
    com modelo leva ao projeto montado, onde está o aviso com Desfazer; "Editar" aberto a partir da Divisão, do Início ou do
    Projeto volta para lá (`?voltar=`, validado por `caminhoDeVolta` em `lib/navegacao.ts` contra uma **lista fechada** de
    destinos, no servidor e na página; passou por `revisor-seguranca`).
  - Lote de CSS feito (`globals.css`; CSS validado com o PostCSS, **não visto rodando**: o `next start` da 3001 precisa de
    novo `build`): `A15` regra global `summary` de 44px; `A16` `<label>` de 44px no checkbox da prévia (a caixa segue de 22px),
    links do login de 44px, `gap` de 8px em `.lote` e `.list-side`, 4px entre os itens do menu "⋯"; `A17` `:active` em abas,
    pílulas e links, botão desabilitado a 60%, `:hover` só em `@media (hover: hover)` (7 regras); `A18` `:focus-visible` de
    3px; `A19` `--casal` #047857 e `--amber` #b45309, erro e "Excluir" #b91c1c, placeholder a 5,5:1 e os 9 textos de 11px
    para 12px; `A13` login/cadastro/onboarding rolam em tela baixa.
  - Ainda em aberto: os achados de esforço M ou menor prioridade dos lotes 5 a 7 (§4) que não aparecem acima.
- **Decisões do Afonso, com parecer de 3 agentes (arquiteto, consultor de negócios, avaliador), em 09/11/2026** — 719 testes:
  - `D1` **feito**: `MODULOS` em `lib/modulos.ts` passa a Mercado → Planejar → Projetos → Tarefas (o 1º ativo fica na barra do celular).
    Confiança baixa a média (lógica de uso, sem dado): se em 2 semanas o "Mais" incomodar, a saída é deixar a pessoa fixar o módulo.
  - `D6` **feito**: o padrão de "De quem é" **continua "eu"** (privado). A Divisão ganhou uma linha quando há gastos só seus do mês em
    categorias onde a casa também gasta (`gastosSeusComCaraDeCasal` em `lib/divisao.ts`); é indício, a pessoa decide.
  - `D8` **feito**: o Início perdeu "Por categoria" e "Por responsável" (existem em Análises) e o 4º indicador (Meta ou Tarefas, repetido
    nos cartões com ação). Com 3 indicadores o CSS já faz o último (a Sobra) ocupar a linha toda.
  - `D10` **feito**: o botão da provisão passa a "Já lancei o gasto" e uma nota explica que a provisão sai da Sobra e que marcar não cria
    lançamento. (Se ainda doer, o próximo passo é abrir o Lançar já preenchido; exige `inicial` com data e responsável.)
  - `D7` **pausado**: `LeitorCupom.tsx` e `cupom.ts` ficam intactos. Hoje só aceita colar link ou chave de 44 dígitos (dá mais
    trabalho que digitar o total) e a consulta ao Open Food Facts envia dados a terceiro (exigiria atualizar a política de privacidade).
  - `A05` **feito**: prop `okMsg` em `ActionButton` e `ActionForm`: "Fixas lançadas.", "Fixa lançada.", "Fixo desfeito neste mês.",
    "Orçamento salvo.", "Conta arquivada/reativada." Tarefas, itens do Mercado e criações com formulário limpo ficam sem aviso (a tela já muda).
  - `A03` **feito, sem migração**: "Excluir" mostra aviso de 7 s com **Desfazer**, que restaura a linha guardada pela auditoria (0010):
    `restaurarLancamento` (só quem excluiu, só nos últimos 2 min, só na própria família; colunas por lista fechada em `lib/restaurar.ts`;
    só o **autor original** restaura, porque o banco exige que quem insere seja o autor (0017) e restaurar a linha de outra pessoa a passaria ao nome de quem desfaz). **Limites:** o comprovante anexado não volta (o aviso diz); texto com 300+ caracteres
    não é restaurado (a auditoria o corta); conflito com fixo relançado ou extrato reimportado dá mensagem clara. Passou por `revisor-seguranca` (sem achado alto; o médio, o autor, está corrigido). Duplo clique no Desfazer mostra "Já existe um lançamento igual" depois de restaurar com sucesso (só confuso). **Conferir no banco real:** que o gatilho `auditar` está ativo em `lancamentos` e que `ator_id` vem preenchido (exclua um lançamento de teste e veja `auditoria.ator_id`).
- **Segurança.** Nenhum achado desta auditoria é de segurança. As correções que tocam actions (`A02`–`A04`, `A09`–`A10`,
  `?voltar=`) devem passar por `revisor-seguranca` (`CLAUDE.md`).
