# Plano do facelift (11/12/2026, aprovado: identidade I, escopo C)

Ajustes do dono na aprovação: "Comprei" é o bloco mais forte (`--teal-dk` com branco, 5,3:1, no lugar de `--m-comprei`)
e "O preço é" é uma barra segmentada (`.segmento`), não pílulas. Fatias 2 em diante ainda não aprovadas.

Só visual: CSS, JSX de apresentação e textos. Sem banco, actions, `lib/` de dinheiro ou `proxy.ts`.

## Linha de base (390 px, banco de teste)

| Tela | O que deve dominar | Decide em 5 s? | Problema |
|---|---|---|---|
| Início | Sobra do mês | Sim | Folgas e notas alongam o cartão; passos já feitos ocupam um terço da tela |
| Extrato | Saldo e lançamentos | Parcial | Totais quebram em "R$ / 6.500,00"; menos de 2 lançamentos visíveis |
| Lançar | Quanto | Sim | Pílulas e folgas empurram o fim para fora |
| Mercado | O que falta; subtotal | Parcial | Blocos demais antes da lista; 3 a 4 itens visíveis |
| Ficha | Total e "Comprei" | Não | 959 px em 717 visíveis; Salvar e situações abaixo da dobra |
| Comparar | Qual sai mais barato | Não avaliado (vazia) | Aviso e "Limpar" pesam sem nada preenchido |

Prints: `.playwright-mcp/comparar-ficha.png`, `comparar-inicio.png`, `comparar-ficha-teclado.png` (fora do git).
Provas: branch local `facelift-provas`, sem push.

## Conselho

**Designer de interface**
- O "circular" vem de raio 18 px e pílulas em tudo; o "distante", de 16 px de margem por campo.
- Raio 12 / 10 e 4 a 6 px entre blocos de um mesmo assunto resolvem os dois.
- Um destaque por tela: preço na ficha, sobra no Início.
- A II tem mais personalidade e o bloco da sobra chama mais.

**Arquiteto front-end**
- Global: `--radius`, `--radius-sm`, `.card` (padding 12, margem 6) e um token `--bloco`.
- Do Mercado: classes `.ficha*` para folha, marcas e rodapé. Server e Client continuam como estão.
- A II troca a fonte em todo o app e exige revisar cada tela; a I não.

**Psicologia de uso**
- Ψ1: Comprei e Salvar passam a ficar à vista, sem rolar.
- Ψ8: as três situações usam tons calmos; "Não tinha" não é vermelho.
- Na II, a sobra em branco sobre framboesa perde o azul/vermelho do positivo e negativo.

**Leis de UX e acessibilidade**
- Proximidade: o vão entre assuntos tem de ser maior que o interno ao bloco.
- Contraste medido: texto das situações entre 12,1 e 13,3; rótulo sobre `--bloco` 6,0 (I) e 6,5 (II).
- `--red` sobre `--bloco` dá 4,12: valor negativo fica em fundo branco.
- Campo sem borda dentro do bloco depende de rótulo e foco visível. É exceção ao `DESIGN.md` §5 e precisa de aprovação.
- Marca escolhida: borda escura de 2 px, além da cor.

**Guardião das regras**
- Teste de funcionalidades passou nas provas.
- "Remover da lista" muda de lugar e "Seção" passa a rolar de lado: listar e aprovar.
- A seção escolhida não pode ficar fora da vista (nas provas, fica).

**Advogado do diabo**
- Fonte e paleta novas não resolvem "circular e distante"; densidade resolve.
- Primeiro a ficha, depois a lista, em commits separados.

## Votação

| Especialista | Identidade | Escopo da fatia 1 |
|---|---|---|
| Designer | II | C |
| Arquiteto | I | B |
| Psicologia | I | C |
| Acessibilidade | I | C |
| Guardião | I | B |
| Advogado do diabo | I | C |
| **Placar** | **I: 5 · II: 1** | **C: 4 · B: 2 · A: 0** |

Vence **I (rosé compacto)** com escopo **C**, em dois commits. A linha da lista densa ainda não tem prova.

## O que muda de lugar ou de uso (precisa de aprovação)

1. "Remover da lista" vai para o rodapé, à esquerda de "Salvar".
2. "Salvar" fica fixo no rodapé da ficha.
3. "Seção do mercado" vira uma linha que rola de lado, abrindo já na seção escolhida.
4. "Neste mercado" vira três blocos grandes com ícone; o rótulo some da tela e continua no leitor de tela.
5. Campos da ficha perdem a borda e passam a ser o próprio bloco.

Ordem dos campos e textos: iguais aos de hoje.

## Fatias (um commit cada)

### 1a. Ficha do item
```
ANTES                      DEPOIS
[Bipar] [Comparar]         [Bipar] [Comparar]
Item [__________]          ▓ Item: Leite integral     ▓
O preço é (..)(..)         ▓ O preço é [..][..][..]   ▓
Quantidade [-][_][+]       ▓ Quantidade     (-) 2 (+) ▓
Preço [__________]         ▓ Preço  5,50  = 11,00     ▓
Seção (10 chips, 4 linhas) ▓ Seção ‹ … › 1 linha      ▓
── dobra ──                [Comprei][Não tinha][Depois]
Neste mercado / Salvar     [Remover]        [Salvar]  fixo
```
Arquivos: `globals.css`, `components/compras/EditarItem.tsx`, `DESIGN.md`.
Tokens novos: `--bloco #f1ecea`, `--m-comprei #ecdcd9`, `--m-nao #f8e8cc`, `--m-depois #e6e2df`.

### 1b. Lista do Mercado
```
[campo][mic][bip][+]       [campo][mic][bip][+]
[Comparar embalagens]      [Comparar embalagens]
[cartão progresso]         [progresso + estimativa, 2 linhas]
[cartão por seção]         SEÇÃO
  linha 52 px                linhas 48 px, coladas
  3 a 4 itens visíveis       6 ou mais itens visíveis
```
Arquivos: `globals.css`, `app/(app)/compras/page.tsx`, `components/compras/ItemDaLista.tsx`.

### 2. Início
```
[Sobra 32 px          ]    [Sobra 40 px        ]  branco
 Gasto     Vence           [Gasto   ][Vence    ]  blocos
 como chegamos / nota       como chegamos / nota
[cartões, 12 px entre]     [cartões, 6 px entre]
```
Arquivos: `globals.css`, `app/(app)/dashboard/page.tsx`.

### 3. Lançar
```
(− Gasto)(+ Receita)       [− Gasto][+ Receita]
Quanto? [R$ ____]          ▓ Quanto? R$ 0,00        ▓
campos com 12 px           ▓ blocos com 4 px        ▓
botão no fim da rolagem    [Lançar gasto] fixo  (muda lugar: pedir)
```
Arquivos: `globals.css`, `components/lancamentos/LancamentoRapido.tsx`.

### 4. Extrato
```
abas / [Filtros]           abas / Filtros em uma linha
[R$ ¶ 6.500][..][..]       [R$ 6.500,00][..][..] sem quebra
cartão do dia, 160 px      linhas de ~72 px
```
Arquivos: `globals.css`, `app/(app)/lancamentos/page.tsx`.

### 5 em diante
A pagar e receber, Cartões, Planejar, Projetos, Tarefas, Casa/Casal/Pets, Conta.

## Verificação por fatia
`npm run check`, `npm run build`, prints a 360 e 390 px, teclado, `code-review-fundoamado`. Teclado do iPhone real só na Prévia, com você.

## Fora do facelift (achados)
- **Lançar:** com o cursor em "O que foi?", o primeiro toque em "Lançar gasto" se perde (o `onBlur` desloca o botão, `LancamentoRapido.tsx:401`). Reproduzido no navegador; não testado no iPhone.
- `npm run dev:staging` não sobe (`--env-file= is not allowed in NODE_OPTIONS`).

---

# Rodada 2 (11/12/2026, aprovada: toque perdido pela opção B, fatia 2 pela opção A)

## Fase 1: achados
- **Teste do iPhone da Prévia: resultado não informado.** Pendente: ficha com teclado, "Comprei" + Salvar, seção à vista, 1º toque em "Lançar gasto", 1º toque na forma de pagamento. Qualquer falha entra antes de tudo.
- **Causa raiz do toque perdido (reproduzida a 390 px, banco de teste):** com o cursor em "O que foi?" e a descrição "Farmácia da esquina", o `onBlur` (`LancamentoRapido.tsx:405`) preenche a categoria. Aparecem a linha "Em Saúde - Farmácia" e o bloco "Onde foi?", e tudo abaixo desce **105 px** entre o toque e a soltura. O clique cai no formulário, não no botão.

| Alvo (toque de mouse a 390 px) | Deslocou no `blur` | Toque funcionou? |
|---|---|---|
| Forma de pagamento "Débito" | 105 px | não |
| Forma "Dinheiro" | 105 px | não |
| Link "Detalhar" | 105 px | não |
| Controle: descrição "Xyz qualquer coisa" (sem categoria) | 1 px | sim |

- Alvos abaixo da descrição que mudam de lugar: Categoria (a dica "Em …"), "Onde foi?", Como pagou, Cartão/Parcelas ou Pagamento/Frequência/Conta, escopo "De todos / Só meu" (só com família), projetos, erro, Detalhar. O botão já foi tratado em `aea9aee`.
- Mesmo padrão em outras telas (`onBlur`): `LancamentoForm.tsx:450` (**não é afetado**: a categoria já entra a cada tecla, no `onChange`, então o `blur` não muda nada); `ItemDaLista.tsx:161` (preço inline: salva ao sair, sem mudar o que está abaixo); `Avisos.tsx:46` (só reinicia o relógio do aviso). Nenhum outro caso achado.
- **"Primeiros passos" já some com 4 de 4 feitos** (`checklistInicio.completo`, `src/lib/inicio.test.ts`). A opção B da fatia 2 já é o comportamento de hoje.
- Início "antes" a 360 e 390 px (sem rolagem lateral): painel 308 e 292 px (medido de novo no commit 2, mesmo script); fotos `.playwright-mcp/f2-antes-inicio-360.png` e `-390.png`.

## Conselho

**Designer de interface**
- Alvo que se mexe sob o dedo é defeito de acabamento, não de lógica; reservar 105 px vazios seria pior que o bug.
- Sobra a 40 px em fundo branco; "Gasto" e "Vence" em `--bloco` viram dois blocos iguais, subordinados.
- O painel não encolhe: o ganho é hierarquia, não altura (ver as medidas reais abaixo).

**Arquiteto front-end**
- Causa: o `blur` aplica a interpretação do texto e o layout muda entre o `mousedown` e o `click`.
- Correção da raiz: o `mousedown` num botão ou link do formulário segura o foco, e o texto entra no `click` em fase de captura, antes da ação tocada. Generaliza o que `aea9aee` fez no botão, num lugar só (o `<form>`).
- A categoria continua sendo preenchida no mesmo momento de hoje; só o alvo deixa de se mexer. Sem dependência nova.

**Psicologia de uso**
- Ψ1: toque que não faz nada é falha invisível; a pessoa repete ou desiste.
- MOTOR §6.1: a sobra manda, com a frase que a explica; vermelho só em risco real, em fundo branco. Por isso a sobra fica no branco e não no bloco (vermelho sobre `--bloco` dá 4,12:1).
- Gasto e Vence em bloco: dois números secundários, de relance.

**Leis de UX e acessibilidade**
- Fitts: o alvo não pode se mover durante o toque.
- Proximidade: 4 px entre os blocos de indicadores, mais que isso entre assuntos.
- Contraste medido: `--ink-3` sobre `--bloco` 6,0:1; `--teal-dk` 4,5:1; `--ink-2` 8:1; sobra negativa só em branco.
- Alvos de 44 px ou mais: os blocos têm ≥ 56 px.

**Guardião das regras**
- Nenhuma função some ou muda de lugar. F001 (Resumo do mês) fica onde está; "Como chegamos na sobra" segue recolhido.
- Toque perdido: não muda o uso, só faz funcionar o que já estava prometido; não exige aprovado de função.
- A opção B da fatia 2 é no-op (ver achados).

**Pragmático / advogado do diabo**
- Playwright no `check` quebra o CI: não há banco de teste nem credenciais lá.
- Uma regressão de uma linha não justifica um framework; o skill `testing-qa` diz "não adicionar framework novo".
- Um teste de trava de código-fonte (como o de `aea9aee`) mais a reprodução no navegador bastam por ora.

## Votação

| Especialista | Toque perdido | Fatia 2 |
|---|---|---|
| Designer | B | A |
| Arquiteto | B | A |
| Psicologia | B | A |
| Acessibilidade | C | A |
| Guardião | B | A |
| Advogado do diabo | B | A |
| **Placar** | **B: 5 · C: 1 · A: 0** | **A: 6 · B: 0** (B = A) |

**Custo da C** (`@playwright/test` 1.66.0, só em `devDependencies`, não entra no bundle): dependência nova e navegador a baixar (~150 MB por máquina); precisa de e-mail e senha da conta no banco de teste num `.env` ignorado pelo git; cerca de 20 a 40 s por rodada (sobe o app e faz login); no CI não roda (sem banco de teste). Se entrar, fica num script à parte (`npm run test:telas`), **fora** do `npm run check`. Exige decisão sua, porque `testing-qa` hoje proíbe framework E2E.

## Plano em dois commits

### Commit 1: toque perdido em todo o formulário do "+"
- `LancamentoRapido.tsx`: o `onMouseDown` e o `onClick` saem do botão de lançar e vão para o `<form>` (`onMouseDown`; `onClickCapture`). Vale para qualquer `button` ou `a` com o cursor na descrição. Inputs e a data continuam recebendo o foco.
- O botão de lançar mantém a regra de `aea9aee`: se do texto saiu valor ou forma, o toque só mostra os campos.
- Teste: Vitest de trava no código-fonte (atualiza `LancamentoRapido.test.ts`); prova no navegador, antes e depois, em forma de pagamento, conta e Detalhar (a tabela acima deve virar "sim").
- Sem dependência nova. Verificação: `npm run check`, `npm run build`, `code-review-fundoamado`.

### Commit 2: Início (fatia 2)
```
360 px, ANTES (308 px de painel)        DEPOIS (305 px medidos)
┌──────────────────────────────┐       ┌──────────────────────────────┐
│ Sobra do mês                 │       │ Sobra do mês                 │
│ R$ 6.025,30  (32 px)         │       │ R$ 6.025,30  (40 px, branco) │
│ se nada mudar até o fim...   │       │ se nada mudar até o fim...   │
│                              │ 16    │ ┌────────────┐ ┌───────────┐ │ 4
│ Gasto até hoje   Vence em 7d │       │ │Gasto até   │ │Vence em   │ │
│ R$ 474,70        R$ 0,00     │       │ │hoje        │ │7 dias     │ │
│ Sem gastos de... nada vence..│       │ │R$ 474,70   │ │R$ 0,00    │ │
│                              │       │ │Sem gastos..│ │nada vence │ │
│ ──────────────────────────── │ 14    │ └──────bloco─┘ └────bloco──┘ │
│ ▸ Como chegamos na sobra     │       │ ▸ Como chegamos na sobra     │ 8
│ Gasto e sobra pela data...   │ 12    │ Gasto e sobra pela data...   │ 6
└──────────────────────────────┘       └──────────────────────────────┘
cartões: 6 px entre si (já vale desde a 1a)
```
- Arquivos: `globals.css` (`.inicio-ind`, `.inicio-ind-item`, `.inicio-ind-item.destaque`, `.inicio-painel .premissa`, `.inicio-nota`) e `DESIGN.md`. Sem token novo (usa `--bloco`). Sem `dashboard/page.tsx` além do necessário.
- O que muda de lugar: nada. Textos iguais.
- Verificação: `npm run check`, `npm run build`, prints 360 e 390 px antes e depois, sem rolagem lateral, `code-review-fundoamado`.
- Push só da `facelift`.

## Fora do escopo (só mencionado)
- Extrato: os três totais ainda quebram em "R$ / 6.500,00" a 390 px (fatia 4).
- Lançar: nada além do toque perdido.

## Resultado medido (commit 2, mesmo script nos dois estados, 360 e 390 px, banco de teste)

| | Antes | Depois |
|---|---|---|
| Painel a 360 px | 308 px | **303 px** |
| Painel a 390 px | 292 px | **289 px** |
| Sobra | 32 px | 40 px, fundo branco |
| Blocos Gasto / Vence | sem bloco | 98 px (360) e 84 px (390), 4 px entre eles |
| Entre painel e "Primeiros passos" | 6 px | 6 px (já vinha da 1a) |
| Pior caso: sobra "−R$ 99.999,99" a 40 px | | cabe (306 de 306 e 336 de 336), sem rolagem lateral |
| Pior caso: bloco "R$ 123.456,78" | | cabe a 360 e 390 px (valor dos blocos em `clamp(16px, 5vw, 20px)`) |
| Desktop (1280 px) | fio e preenchimento de sempre | idem (corrigido: os blocos não valem ali) |

A estimativa da Fase 2 (~305 px) acertou o 360 px por sorte. Com o preenchimento de 8 px por 10 px o painel **cresceu** (318 px nos dois): os blocos estreitam o texto de apoio, que passou a 3 linhas a 390 px. Ajustado para preenchimento 6 px por 8 px, texto de apoio dos blocos em 12 px e 2 px sob a sobra. O ganho da fatia é de hierarquia (a sobra manda), não de altura: o painel fica praticamente do mesmo tamanho.

## Revisão do `avaliador-produto` (14 achados, só leitura) e o que foi feito

Corrigido por decorrer dos dois commits: **2** (o teclado não fechava mais depois do toque: agora fecha no clique, menos no microfone), **8** (valor de seis dígitos passava 4 px do bloco a 360 px, confirmado e corrigido) e **12** (no desktop os blocos ganhavam fundo e preenchimento, confirmado e corrigido).
**1** (Detalhar perderia o que o texto preencheu) **não se reproduziu**: com "Uber 24,50 pix" e o valor vazio, o Detalhar abriu com `valor=24.50&descricao=Uber`. Resta só um detalhe: a forma "lembrada" que ele guarda pode ser a anterior à do texto.

Listado, não feito (fora do escopo aprovado: textos, ordem, cor com contraste a medir, ou comportamento pré-existente):
- **3** Enter/"Avançar" do teclado no valor envia em vez de ir para a descrição (já era assim).
- **4** o toque em "Lançar" que só mostra os campos não diz por quê (mensagem nova: texto).
- **5** "Onde foi?" antes de campos obrigatórios e botão que não é fixo (mudaria o lugar de uma função: precisa de aprovado; é a fatia 3 do plano).
- **6** e **7** a frase da sobra não diz o que foi descontado, e o "por dia" fica escondido no "Como chegamos" (textos novos).
- **9** atraso em vermelho: sobre `--bloco` o `--red` dá 4,1:1 e reprova AA; só com outro fundo.
- **10** "Vence em 7 dias" e o card "Vencimentos" somam coisas diferentes com a mesma palavra.
- **11** "Gasto até hoje" soma todos e a sobra é só sua; a nota está longe do número.
- **13** "Lance a renda" em mês passado abre com a data de hoje.
- **14** o microfone usa o texto do render em que foi tocado (já existia).
- Ideias de menos toques no Lançar (chip "Hoje" no lugar de "Quando?", lembrar o escopo): mudam o uso e o D6; só com decisão do dono.

## Publicação

**Publicado em 11/12/2026:** `main` = `7ce660d` (fast-forward, 7 commits da `facelift`, sem migração, action, proxy nem `next.config.ts`). Deploy de produção `fundoamado-6wscadwgt`; anterior (para `vercel rollback`) `fundoamado-hn1f7lgts`. Fica para depois: microfone, rolagem do "+" e fatia 3.
