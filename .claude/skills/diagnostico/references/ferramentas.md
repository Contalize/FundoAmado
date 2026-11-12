# As 21 ferramentas aplicadas ao FundoAmado

Ler só a seção das ferramentas escolhidas no passo 2 do `SKILL.md`. Cada uma traz: para que serve, quando
**não** usar, como aplicar aqui, o que entregar e a armadilha mais comum. Os exemplos com 🔎 são casos reais
do projeto, documentados; os marcados *(ilustração)* só mostram o formato e não são decisão.

**Sumário**
- Estruturar e verificar: [1 MECE](#1-mece) · [2 Teste de hipótese](#2-teste-de-hipótese)
- Causa raiz: [3 RCA](#3-rca--análise-de-causa-raiz) · [4 5 porquês](#4-cinco-porquês) · [5 Ishikawa](#5-ishikawa--espinha-de-peixe)
- Priorizar e decidir: [6 Eisenhower](#6-matriz-de-eisenhower) · [7 Matriz de decisão](#7-matriz-de-decisão-ponderada) · [8 Custo-benefício](#8-análise-de-custo-benefício) · [9 Campo de forças](#9-campo-de-forças-lewin)
- Estratégia: [10 SWOT](#10-swot-cruzada) · [11 Porter](#11-cinco-forças-de-porter) · [12 Ansoff](#12-matriz-de-ansoff) · [13 BCG](#13-matriz-bcg-dos-módulos) · [14 Oceano azul](#14-oceano-azul--matriz-errc)
- Gerar alternativas: [15 Primeiros princípios](#15-primeiros-princípios) · [16 Pensamento lateral](#16-pensamento-lateral) · [17 Seis chapéus](#17-seis-chapéus)
- Risco e plano: [18 Pré-mortem](#18-pré-mortem) · [19 Cenários](#19-planejamento-de-cenários) · [20 OODA](#20-ciclo-ooda) · [21 CPM](#21-caminho-crítico-cpm)

---

## Estruturar e verificar

### 1. MECE
Dividir um problema em partes **mutuamente exclusivas** (nada conta duas vezes) e **coletivamente exaustivas**
(nada fica de fora). É a base das outras: sem ela, a lista de oportunidades repete itens e esquece áreas.

- **Não usar** como fim em si. É arrumação; o valor está no que vem depois.
- **Como aplicar aqui.** Escolher **um** eixo de corte e ficar nele:
  - *por área do app:* Início · Extrato/Lançar · Importar · Análises · os módulos de `src/lib/modulos.ts`
    (Mercado, Planejar, Projetos, Tarefas) · Casa/Casal · Entrada e Conta (cadastro, convites, termos,
    privacidade) · Infra (Supabase, Vercel, auth/proxy) · App antigo (`Código.gs`);
  - *por camada:* dado (schema, RLS, migrações) · regra (`src/lib`) · ação (`actions.ts`) · tela · operação
    (deploy, aplicar migração, git).
  Conferir: cada item cabe em exatamente um balde; balde vazio é dito ("Análises: nenhum achado") em vez de
  sumir.
- **Entrega:** lista ou tabela por balde.
- **Armadilha:** misturar eixos ("UX" ao lado de "Lançar"): o mesmo achado entra nos dois.

### 2. Teste de hipótese
Toda afirmação que não veio de uma fonte é hipótese. Testar antes de concluir, procurando o que a
**derrubaria**, não o que a confirma.

- **Como aplicar aqui.** Para cada hipótese: *se for verdade, então …* (previsão que dá para checar) → teste
  mais barato que decide. Testes disponíveis, do mais barato ao mais caro: ler o caminho no código
  (`Grep` da função até a tela) · `git log -S` · `select count(*)`/agregado pelo MCP · teste Vitest numa
  função pura de `src/lib` · banco local (`npx supabase db start`, precisa do Docker) · o teste de 5 minutos
  de `MOTOR_E_PSICOLOGIA.md` §8 com a Mariana ou o Afonso.
- **Entrega:**

  | Hipótese | Se verdade, então… | Teste | Resultado | Status |
  |---|---|---|---|---|
  | … | … | `arquivo:linha` / consulta | o que deu | confirmada · derrubada · sem teste |

- **Armadilha:** dar a hipótese por confirmada porque "faz sentido". Com 2 usuários, um único caso já
  derruba uma regra geral; nenhum caso não prova que ela vale.

---

## Causa raiz

### 3. RCA — análise de causa raiz
O processo inteiro, do sintoma à prevenção. Os 5 porquês e o Ishikawa são instrumentos dele.

1. **Definir:** o quê, onde (tela/rota/tabela), desde quando (commit/migração), quanto (quantos registros ou
   meses afetados — por contagem, sem copiar os dados).
2. **Conter:** se um número errado está sendo mostrado agora, dizer qual contenção existe (aviso, ocultar o
   painel, como foi feito com a Divisão em 04/11).
3. **Achar a causa:** 5 porquês; Ishikawa quando houver suspeita de mais de uma.
4. **Corrigir a causa**, não o sintoma.
5. **Verificar:** como provar que parou (teste que falhava e passa, contagem que zera).
6. **Prevenir:** o que impede a volta — teste, `check` no banco, constraint, regra no `CLAUDE.md` ou num doc.

- **Entrega:** os 6 passos, 1–3 linhas cada, separando **sintoma**, **causa imediata** e **causa raiz**.
- **Armadilha:** parar na causa imediata ("o código lia o campo errado") sem perguntar por que o modelo
  permitia ler o campo errado.

### 4. Cinco porquês
Perguntar "por quê?" sobre a resposta anterior até chegar numa causa que está sob nosso controle: uma
regra, um processo, um modelo de dados. Cinco é referência, não meta.

- **Como aplicar aqui.** Cada "porque" leva fonte (`arquivo:linha`, doc, commit). Parar quando corrigir
  aquilo impediria a volta do problema. Nunca terminar em pessoa ("o agente errou", "a Mariana não viu"):
  perguntar por que o processo deixou o erro passar.
- 🔎 **Caso real** (`VISAO_PRODUTO.md`, decisões de 04/11): a Divisão mostrava quem deve a quem errado →
  porque usava `created_by` como pagador → porque o dado não tem quem pagou → porque o modelo de lançamento
  nunca guardou pagador (só a parte de cada um) → porque a divisão foi desenhada antes de existir o caso
  "um lança pelo outro / fixo automático / extrato importado". Causa raiz: **modelo sem `pago_por`**.
  Correção decidida: `pago_por` preenchido sozinho + percentual combinado, não um ajuste no painel.
- **Entrega:** cadeia numerada; marcar o elo que é a causa raiz e a correção nesse elo.
- **Armadilha:** um único caminho quando há dois motivos. Se um "porque" tem duas respostas, abrir o
  Ishikawa.

### 5. Ishikawa — espinha de peixe
Diagrama de causa e efeito: o problema na "cabeça" e as causas possíveis agrupadas em categorias. Serve
para não fixar na primeira explicação.

- **Categorias (6M adaptados a software):**
  - **Método** — o fluxo: ordem dos passos na tela, o que a action faz, como uma migração chega ao banco
    (colada no SQL Editor + `migration repair`).
  - **Máquina** — a pilha: Next 16, Supabase (RLS, funções `security definer`), Vercel, Safari no iPhone, PWA.
  - **Material** — o dado: schema, constraints, importação OFX/CSV, dado vindo do GAS.
  - **Mão de obra** — quem usa e quem desenvolve: Afonso, Mariana, várias sessões de agente mexendo em
    paralelo ("a outra ferramenta" dos docs).
  - **Medida** — como sabemos que está certo: `npm run check`, testes Vitest, conferência com banco/planilha.
  - **Meio** — o contexto de uso: rede móvel, dentro do mercado, uma mão, pressa.
- **Entrega:** uma lista por categoria; marcar cada causa como **[fato]** ou **[hipótese]**; escolher as 1–2
  mais prováveis e aprofundar com 5 porquês.
- **Armadilha:** encher todas as categorias para "completar o desenho". Categoria sem causa plausível fica
  vazia.

---

## Priorizar e decidir

### 6. Matriz de Eisenhower
Separar urgente de importante. Aqui:
- **Importante** = gravidade A (erro de dado, perda do digitado, ação sem volta, número errado) ou bloqueio
  de uso real (a Mariana entrar; abrir ao público).
- **Urgente** = está acontecendo agora ou tem data (conta que vence, migração pendente de que o app já
  depende, trabalho sem commit/push que pode se perder).

| | Urgente | Não urgente |
|---|---|---|
| **Importante** | Fazer agora | Agendar (entra no roteiro com data) |
| **Não importante** | Automatizar ou passar adiante (um agente, uma regra, um passo de painel do Afonso) | Eliminar (P6) |

- **Armadilha:** tudo cair em "fazer agora". Se mais de 3 itens caem lá, o critério de urgente está frouxo.

### 7. Matriz de decisão ponderada
Opções nas linhas, critérios nas colunas, cada critério com peso, nota de 1 a 5.

- **Como aplicar aqui.** Critérios vêm dos princípios de `VISAO_PRODUTO.md` §1, mais esforço e risco.
  Escolher 4–6 que de fato diferenciem as opções (aplicar MECE aos critérios: "menos ação" e "menos
  toques" contam duas vezes). Mostrar os pesos **antes** de dar as notas.
- **Entrega:** tabela com total ponderado e uma linha de **sensibilidade**: o vencedor muda se o critério de
  maior peso cair pela metade? Se mudar, dizer.
- **Armadilha:** precisão de mentira (nota 3,7). Notas inteiras, e a justificativa de cada nota alta ou
  baixa em uma linha.

### 8. Análise de custo-benefício
- **Custos:** esforço (P/M/G → horas), custo variável (R$ por uso: WhatsApp por mensagem, OCR com IA,
  agregador de Open Finance), manutenção (mais código, migração, superfície de LGPD, mais coisa para o
  `revisor-seguranca`), atenção do usuário (campos e toques a mais).
- **Benefícios:** minutos poupados por mês × frequência, erros evitados (F×G), risco reduzido, receita (só
  no cenário público).
- **Como aplicar aqui.** Separar **hoje (o casal)** de **público (depois do L2)**: benefício para usuário
  que ainda não existe é hipótese e não pode decidir sozinho.
- **Entrega:** tabela custo × benefício por opção e o "se paga em…" quando der para estimar.
- **Armadilha:** esquecer a manutenção. Código novo custa toda vez que algo ao redor muda.

### 9. Campo de forças (Lewin)
Forças que empurram a mudança × forças que seguram, intensidade 1–5. Mudança anda mais tirando a maior
força contrária do que empurrando mais forte.

- **Como aplicar aqui.** Forças contrárias típicas: migração que precisa ser colada à mão no SQL Editor;
  a Mariana ainda não usa; trabalho sem push; telas sem teste automático; dado legado do GAS; sessões
  paralelas mexendo nos mesmos arquivos.
- **Entrega:** duas colunas com intensidade e, abaixo, a ação sobre a **maior** força contrária.
- **Armadilha:** fazer a lista e não agir na força principal.

---

## Estratégia

Estas ferramentas olham o FundoAmado como produto que vai a público (`VISAO_PRODUTO.md` §1). Concorrentes,
preços e tendências já pesquisados estão em `PESQUISA_APPS_FINANCAS.md` e `VISAO_PRODUTO.md` §3.8–§3.11:
partir de lá e só pesquisar o que faltar, com fonte e data.

### 10. SWOT cruzada
Forças e fraquezas (internas: código, dado, motor, time de 1 pessoa + agentes) × oportunidades e ameaças
(externas: mercado, regulação — Pix Automático, Open Finance, LGPD —, fornecedores).

- **Como aplicar aqui.** O valor está no **cruzamento**, não nas quatro listas:
  - **F×O** — usar a força para pegar a oportunidade;
  - **F×A** — usar a força para se defender;
  - **Fr×O** — corrigir a fraqueza que impede a oportunidade;
  - **Fr×A** — o ponto de maior risco.
- **Entrega:** as quatro listas curtas (≤ 4 itens, com fonte) e 1–2 ações por cruzamento.
- **Armadilha:** SWOT sem cruzamento é só uma lista.

### 11. Cinco forças de Porter
Quão atraente e disputado é o mercado em que o app vai entrar.

- **Forças, lidas para este app:**
  - **Rivalidade:** apps de finanças pessoais, apps de dividir conta, apps de casamento (os mapeados em
    `PESQUISA_APPS_FINANCAS.md` §2).
  - **Novos entrantes:** bancos com conta conjunta e recursos de casal; quem usar Open Finance.
  - **Substitutos:** planilha (o próprio app antigo era uma), grupo de WhatsApp, anotação, não controlar.
  - **Poder dos fornecedores:** Supabase, Vercel, agregadores de Open Finance, Meta (WhatsApp), provedores
    de IA — preço e dependência.
  - **Poder do comprador:** custo de troca baixo e muitos apps grátis.
- **Entrega:** intensidade (baixa/média/alta) por força com fonte e a implicação para o produto em 1 linha.
- **Armadilha:** concluir "mercado ruim, desistir". A saída útil é *onde* a pressão é menor (ver Oceano azul).

### 12. Matriz de Ansoff
Para onde crescer: produto atual/novo × mercado atual/novo.

| | Mercado atual (casais no Brasil) | Mercado novo (trisais, quem divide casa, famílias, noivos) |
|---|---|---|
| **Produto atual** | Penetração: o casal usar mais e melhor (Início, fixos, Mercado) | Desenvolvimento de mercado: o mesmo app para N pessoas (P2) |
| **Produto novo** | Desenvolvimento de produto: projetos de vida (casamento, reforma, imóvel) | Diversificação: ex. intermediar fornecedores *(ilustração; maior risco)* |

- **Entrega:** onde está cada iniciativa do roteiro e qual quadrante o momento pede.
- **Armadilha:** pular para diversificação antes de a penetração funcionar com o próprio casal.

### 13. Matriz BCG dos módulos
Adaptada: em vez de produtos de uma empresa, os **módulos e áreas do app**; em vez de mercado, o **uso real**.

- **Eixos:** participação no uso (fatia das ações do app no período) × crescimento do uso (mês contra
  mês). Medir por contagem de linhas criadas por mês nas tabelas de cada área (ex.: `lancamentos`,
  `itens_compra`, `tarefas`, `projetos`/`projeto_etapas`, `recorrentes`, `metas`, `provisoes`), só
  agregados.
- **Quadrantes:**
  - **Estrela** (muito uso, crescendo): investir.
  - **Vaca leiteira** (muito uso, estável): manter simples e com números certos; não mexer à toa.
  - **Interrogação** (pouco uso, novo ou crescendo): decidir — completar para valer ou cortar.
  - **Abacaxi** (pouco uso, parado): candidato a ocultar ou remover (P6). Tabelas sem tela ou sem uso
    também entram aqui.
- **Armadilha:** módulo recém-lançado sempre parece abacaxi. Dar uma janela (ex.: 4 semanas de uso) antes de
  cortar, e lembrar que com 2 pessoas a amostra é pequena.

### 14. Oceano azul — matriz ERRC
Em vez de competir nos mesmos fatores que os rivais, mudar os fatores. Grade ERRC:

| **Eliminar** — o que o setor acha obrigatório e não precisa existir | **Elevar** — o que deve ficar bem acima do padrão |
|---|---|
| **Reduzir** — o que pode ficar bem abaixo do padrão | **Criar** — o que o setor nunca ofereceu |

- **Como aplicar aqui.** Listar os fatores em que os apps de `PESQUISA_APPS_FINANCAS.md` competem (nº de
  gráficos, categorias, integrações, digitação…), dar nota ao FundoAmado e à média, e preencher a grade.
- **Entrega:** a grade e a "curva de valor" em tabela (fator × nota nossa × nota média).
- **Armadilha:** "Criar" virar uma lista de funcionalidades. Pela P6, cada "Criar" pede um "Eliminar" ou
  "Reduzir" do mesmo tamanho.

---

## Gerar alternativas

### 15. Primeiros princípios
Descer até o que é verdade básica e reconstruir a solução dali, sem copiar o que já existe nem o que os
concorrentes fazem.

- **Como aplicar aqui.** (1) Escrever a solução atual e as suposições dela. (2) Para cada suposição: "isso
  é necessário ou é costume?". (3) Ficar só com as verdades (ex.: *a pessoa precisa saber quanto pode gastar
  até o fim do mês*; *dinheiro do casal precisa fechar com o banco*). (4) Reconstruir a menor solução que
  atende só a elas.
- **Entrega:** suposições derrubadas, verdades que ficaram e a solução reconstruída.
- **Armadilha:** derrubar tudo e não reconstruir nada concreto. Terminar sempre com uma proposta de tela ou
  dado.

### 16. Pensamento lateral
Sair da trilha óbvia de propósito. Técnicas que funcionam aqui:
- **Inverter:** "como fazer o casal brigar por dinheiro com este app?" → cada resposta vira algo a evitar.
- **Provocação:** "e se não existisse a tela de lançar?" → o que teria de acontecer sozinho.
- **Analogia:** quem já resolveu algo parecido (checklist de aviação para fechar o mês, lista de mercado
  para compras de reforma).
- **Tirar uma restrição:** "e se tivesse Open Finance de graça?" → o que disso dá para fazer sem ele.
- **Entrega:** ≥ 5 ideias e o filtro pelos princípios P1–P8; sobrevivem 1–3.
- **Armadilha:** guardar todas as ideias. O filtro é a parte que vale.

### 17. Seis chapéus
Olhar uma proposta por seis ângulos, um de cada vez, para não misturar fato com medo com entusiasmo.

| Chapéu | Pergunta | Aqui |
|---|---|---|
| Branco | Que fatos e dados temos? | código, contagens, docs |
| Vermelho | O que se sente? | como a Mariana e o Afonso se sentem usando; dinheiro de casal é emocional (`MOTOR_E_PSICOLOGIA.md` §5) |
| Preto | O que pode dar errado? | número errado, LGPD, mais trabalho |
| Amarelo | O que ganha? | minutos, erros evitados, paz |
| Verde | Que alternativas existem? | outras formas, mais simples |
| Azul | O que concluímos e qual o próximo passo? | decisão e dono |

- **Entrega:** 2–4 itens por chapéu, nessa ordem, e o Azul fecha com a recomendação.
- **Armadilha:** pular o Vermelho por parecer pouco técnico. Em app de casal, é ele que decide se o app
  continua sendo aberto.

---

## Risco e plano

### 18. Pré-mortem
"É daqui a 3 meses e isso fracassou. O que aconteceu?" Imaginar o fracasso como fato ajuda a ver riscos
que o otimismo esconde.

- **Falhas que já aconteceram neste projeto** (usar como checklist):
  migração pronta e não aplicada no banco real; trabalho de dias numa branch sem push; outra sessão ou
  ferramenta mexendo nos mesmos arquivos ao mesmo tempo; `npm run build` com o servidor da 3001 no ar;
  CRLF gerando divergência falsa no `db diff`; SQL que falhou no SQL Editor com erro 42601 (a 0021, commit
  `80c5a76`); número na tela usando o campo errado (a Divisão com `created_by`).
- **Entrega:**

  | Como fracassou | Probabilidade | Impacto | O que no plano evita | Muda o plano? |
  |---|---|---|---|---|

- **Armadilha:** listar os riscos e não mudar nada no plano. Pelo menos o risco do topo tem de virar um
  passo.

### 19. Planejamento de cenários
Escolher as **2 incertezas** que mais mudam a decisão e montar 4 cenários (2×2).

- **Incertezas típicas aqui** *(ilustração)*: "a Mariana passa a usar todo dia?" × "o grupo cresce para 3+
  pessoas ou para público?"; "Open Finance fica acessível e barato?" × "o público adota?".
- **Entrega:** para cada cenário — o que acontece, o **sinal precoce** que avisa que estamos nele, e o que
  fazer. Fechar com os **movimentos robustos**: os que servem em pelo menos 3 dos 4.
- **Armadilha:** escolher o cenário favorito e planejar só para ele.

### 20. Ciclo OODA
Observar → Orientar → Decidir → Agir, e repetir. Ganha quem roda o ciclo mais rápido e com a orientação
certa. É o esqueleto da revisão geral (`SKILL.md` §3) e o roteiro para incidente em produção.

- **Em incidente:** *Observar* — logs do Supabase (`query_logs` pelo MCP), da Vercel, o que a
  pessoa viu; *Orientar* — o que mudou por último (`git log`, última migração aplicada); *Decidir* —
  conter primeiro, corrigir depois; *Agir* — menor correção, e voltar a observar.
- **Armadilha:** o "Orientar" sem as decisões já tomadas. Ler `VISAO_PRODUTO.md` §6 antes de propor algo
  que já foi decidido ou recusado.

### 21. Caminho crítico (CPM)
Listar as tarefas, a duração e as dependências; a sequência mais longa é o caminho crítico: atrasar
qualquer item dele atrasa tudo. O resto tem folga.

- **Como aplicar aqui.** Dependências comuns: migração → action → tela; action → `revisor-seguranca`;
  migração → **o Afonso colar no SQL Editor** → `migration repair`; tela → teste com a Mariana. Os passos
  humanos quase sempre estão no caminho crítico e são os que se esquecem.
- **Entrega:**

  | Tarefa | Depende de | Duração | No caminho crítico? | Folga |
  |---|---|---|---|---|

  e o caminho escrito em uma linha (`A → C → F → G`).
- **Armadilha:** calcular só o tempo de código e deixar fora espera, revisão e aplicação no banco.
