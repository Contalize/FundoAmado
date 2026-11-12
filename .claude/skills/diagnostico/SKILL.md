---
name: diagnostico
description: >
  Diagnóstico e decisão com as 21 ferramentas clássicas (MECE, RCA, 5 porquês,
  Ishikawa, Eisenhower, matriz de decisão, custo-benefício, campo de forças,
  SWOT, 5 forças de Porter, Ansoff, BCG, oceano azul, primeiros princípios,
  pensamento lateral, seis chapéus, teste de hipótese, pré-mortem, cenários,
  OODA, caminho crítico CPM) aplicadas ao FundoAmado (web/ e Código.gs). Usar
  quando o pedido for achar causa raiz ("por que isso acontece", "número não
  bate", "isso volta a quebrar"), priorizar ("o que fazer primeiro", "temos
  muita coisa pendente"), decidir se vale construir algo, definir rumo de
  produto/mercado/monetização, planejar uma fase grande ou revisar a saúde do
  sistema ("oportunidades de melhoria", "profissionalizar", "/diagnostico").
  Só lê e recomenda; não muda código.
---

# Diagnóstico — achar a causa, escolher o caminho, planejar sem surpresa

Este projeto segue "poucas funções, mas muito bem feitas". As 21 ferramentas servem a isso: cortar o que não
tem uso, achar a causa de verdade antes de corrigir e escolher pelo que muda a vida do casal/grupo, não pelo
que é mais fácil de codar. Uma ferramenta só entra no diagnóstico se mudar a decisão. Usar as 21 sem
necessidade é teatro: deixa o relatório longo e esconde a resposta.

## 1. Enquadrar (sempre, antes de qualquer ferramenta)

Escrever em 3 linhas:
- **Pergunta:** o que se quer decidir ou entender, numa frase que tenha resposta.
- **Tipo:** um dos da tabela do passo 2.
- **Pronto quando:** o que o relatório precisa entregar para a pessoa poder agir (ex.: "a causa com prova e
  a menor correção", "os 5 próximos itens em ordem").

Se a pergunta for vaga demais para ter resposta ("melhorar o app"), propor 2–3 recortes e perguntar qual,
ou cair na **revisão geral** (tipo 7).

## 2. Escolher as ferramentas pelo tipo de pergunta

| # | Tipo de pergunta | Ferramentas (nesta ordem) |
|---|---|---|
| 1 | Algo está errado: bug, número que não fecha, erro que volta | MECE → teste de hipótese → 5 porquês → Ishikawa (se houver mais de uma causa) |
| 2 | Muita coisa pendente, o que fazer primeiro | MECE (juntar e tirar duplicata) → Eisenhower → matriz de decisão → caminho crítico (se houver dependência) |
| 3 | Vale construir X? Adotar Y? | primeiros princípios → custo-benefício → campo de forças → pré-mortem |
| 4 | Rumo do produto, mercado, lançamento, monetização | SWOT → 5 forças de Porter → Ansoff → BCG → oceano azul → cenários |
| 5 | Plano de uma fase ou entrega grande | caminho crítico → pré-mortem → cenários |
| 6 | Travado, sem ideia, todas as opções parecem ruins | primeiros princípios → pensamento lateral → seis chapéus |
| 7 | Revisão geral da saúde do sistema | o ciclo OODA inteiro, abaixo |

Combinar tipos é normal (uma revisão geral costuma terminar num tipo 2). Escrever no relatório quais
ferramentas foram usadas e, em uma linha, por que as outras ficaram de fora.

Como aplicar cada uma ao FundoAmado (passos, formato de saída, armadilhas): `references/ferramentas.md`.
Ler só as seções das ferramentas escolhidas.

## 3. Revisão geral = o ciclo OODA

O OODA (observar, orientar, decidir, agir) é o esqueleto; as outras ferramentas entram nas fases.

1. **Observar (fatos):** estado do código, do banco e do uso. Fontes no passo 4. MECE para dividir o
   sistema em partes sem sobreposição (ex.: os módulos do `src/lib/modulos.ts` + entrada/conta + infra +
   app antigo GAS) e não esquecer nenhuma.
2. **Orientar (sentido):** SWOT do app hoje; BCG dos módulos pelo uso real; para cada problema grande,
   5 porquês/Ishikawa até a causa. Teste de hipótese em toda afirmação que vier de inferência.
3. **Decidir:** Eisenhower e matriz de decisão sobre a lista de oportunidades; custo-benefício e campo de
   forças nas 2–3 maiores; pré-mortem na escolhida.
4. **Agir:** plano com caminho crítico e um critério de "funcionou" por item (sinal observável, de
   preferência os de `web/docs/MOTOR_E_PSICOLOGIA.md` §8). A execução fica para depois da decisão do Afonso.

Porter, Ansoff, oceano azul e cenários só entram na revisão geral se a pergunta tocar o lançamento ao
público; para o uso do casal hoje, raramente mudam a decisão.

## 4. Evidência: de onde vêm os fatos

Regra do projeto (`VISAO_PRODUTO.md`): **fatos têm fonte; decisões e propostas são marcadas como tal.** No
relatório, cada afirmação leva uma marca:

- **[fato]** com a fonte: `arquivo:linha`, commit, seção de doc, resultado de consulta ou de comando.
- **[hipótese]** quando é inferência; dizer como testar.
- **[decisão do Afonso]** quando já foi decidido (citar a data em `VISAO_PRODUTO.md` §6).

Onde procurar, nesta ordem:
1. **Código:** `web/src` (Grep/Glob/Read), `web/supabase/migrations`, `Código.gs` para o app antigo.
2. **O que já foi pensado** (não refazer, partir daqui): `web/README.md` (fases), `web/docs/VISAO_PRODUTO.md`
   (princípios P1–P8, roteiro e decisões §6), `MOTOR_E_PSICOLOGIA.md` (invariantes, estado × alvo §7, sinais
   §8), `AUDITORIA_LEIS_UX.md` (35 achados), `PLANO_PROFISSIONALIZACAO.md` (fases e pendências),
   `SEGURANCA.md`, `PESQUISA_APPS_FINANCAS.md`, `LEIS_UX.md`.
3. **Histórico:** `git log --oneline`, `git log -S "<trecho>"` para saber quando e por que algo mudou.
4. **Saúde do código:** dentro de `web/`, `npm run check` (typecheck + lint + Vitest). Se a porta 3001 estiver
   com `next start` no ar, não rodar `npm run build` sem avisar: quebra a página do usuário.
5. **Uso real (banco):** só `select` de contagens e agregados pelo MCP do Supabase (ex.: lançamentos por
   módulo e por mês, última atividade por tabela). Nunca copiar valores, descrições ou nomes de lançamentos
   para o relatório nem para uma busca na web: são as finanças do casal. Nada de escrita no banco aqui.
6. **Mercado (só tipo 4):** WebSearch, com fonte e data; registrar o que valer em `VISAO_PRODUTO.md` §3/§8.

Com 2 usuários, contagem do banco é observação, não estatística. Dizer isso quando a decisão depender dela.

## 5. Réguas que o projeto já tem (usar, não inventar outras)

- **Prioridade = F × G**, a mesma de `AUDITORIA_LEIS_UX.md`: frequência D=4, S=3, M=2, R=1 × gravidade
  A=3 (erro de dado, perda do digitado, ação sem volta, número errado), M=2 (atrito claro), B=1 (polimento).
  **Esforço:** P ≤ ~1 h e 1–2 arquivos · M algumas horas · G desenho novo ou migration. Assim um item do
  diagnóstico se compara direto com os achados `A01`–`A35`.
- **Critérios da matriz de decisão** saem dos princípios P1–P8 de `VISAO_PRODUTO.md` §1 (menos ação, ninguém
  fica de fora, assertivo, celular, privado, poucas funções, cada um vê o que usa, LGPD).
- **Corte:** P6 ("cada módulo entra completo ou não entra"). Toda recomendação de adicionar algo responde
  "o que deixa de existir ou fica mais simples por causa disso?".

## 6. Entrega

Resposta curta (tipos 1, 3 e 6, quando cabe numa tela): no chat. Diagnóstico maior: salvar em
`web/docs/DIAGNOSTICO_<TEMA>.md` (ex.: `DIAGNOSTICO_GERAL_2026-11.md`) e resumir no chat em 5–10 linhas.

Formato do arquivo:

```markdown
# FundoAmado — Diagnóstico: <tema> (<DD/MM/AAAA>)

> Pergunta · tipo · ferramentas usadas (e por que as outras não) · árvore lida (commit) · limites

## 1. Resposta em 5 linhas
## 2. Fatos (com fonte)
## 3. Causa raiz / leitura          <- uma seção por ferramenta usada, só o resultado
## 4. Opções e decisão recomendada  <- tabela com F×G, esforço, custo-benefício
## 5. Riscos (pré-mortem) e plano   <- caminho crítico e critério de "funcionou" por item
## 6. Decisões para o Afonso         <- numeradas, cada uma com a recomendação
```

Regras da entrega:
- A recomendação vem primeiro e é uma só; alternativas, se houver, numa linha cada.
- Não repetir achado que já está em outro doc: citar o código (`A07`, item da Fase 4) e dizer o que muda.
- Nenhum código é alterado. Se a decisão for implementar, esse é outro passo, com o plano aprovado; mudanças
  em migrações, actions ou auth depois passam pelo subagente `revisor-seguranca` (regra do `CLAUDE.md`).
- Decisão tomada pelo Afonso vai para `VISAO_PRODUTO.md` §6 ("Decisões tomadas em <data>").
