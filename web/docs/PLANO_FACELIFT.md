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
