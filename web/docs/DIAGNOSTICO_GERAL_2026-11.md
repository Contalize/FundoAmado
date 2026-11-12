# FundoAmado — Diagnóstico: revisão geral (12/11/2026)

> **Pergunta:** onde estão as maiores oportunidades de melhoria do FundoAmado hoje, e o que fazer primeiro?
> **Tipo:** 7 (revisão geral, ciclo OODA), fechando num tipo 2 (o que fazer primeiro).
> **Pronto quando:** a causa raiz do problema principal com prova, e os próximos passos em ordem, cada um com critério
> de "funcionou", cruzados com `A01`–`A35` (`AUDITORIA_LEIS_UX.md`) e o roteiro (`VISAO_PRODUTO.md` §6).
> **Ferramentas usadas (14):** OODA (esqueleto), MECE, teste de hipótese, RCA com 5 porquês e Ishikawa, SWOT cruzada,
> BCG, Eisenhower, matriz de decisão, custo-benefício, campo de forças, pré-mortem, caminho crítico.
> **De fora (7):** Porter, Ansoff, oceano azul e cenários só mudam decisões de lançamento ao público, que dependem de o
> casal usar o app primeiro; primeiros princípios, pensamento lateral e seis chapéus servem para impasse, e aqui o
> caminho é claro (falta executar).
> **Árvore lida:** commit `2901663` + o stage de 12/11 (126 arquivos). **Banco:** só contagens e datas (`select` pelo
> MCP em 12/11); nenhum valor, descrição ou nome foi copiado. Ferramenta: skill `/diagnostico`.
> **Limites:** há 1 usuário no banco, então tudo aqui é observação, não estatística. Não abri a planilha do app antigo
> nem o painel da Vercel: as hipóteses `H1`–`H3` (§2.7) pedem confirmação e podem mudar a ordem.

---

## 1. Resposta em 5 linhas

1. O código está saudável (790 testes, typecheck e lint limpos). **O problema é de uso, não de código:** no banco real
   há 1 pessoa, e nenhum lançamento foi criado nos últimos 35 dias.
2. **Causa raiz:** a regra do roteiro "cada fase só começa com a anterior em uso real" existe só no texto, sem medida e
   sem momento de conferência. Por isso a construção correu na frente da adoção: 46 commits e ~13 mil linhas desde
   08/10, com a Fase 0 ("colocar no ar") nunca aceita.
3. **O maior risco agora não é de produto:** 5 semanas de trabalho estão só neste disco (46 commits sem push, 126
   arquivos sem commit), o banco não tem backup e os testes manuais rodam no banco real.
4. **Recomendação:** a Fase 0 vira o único trabalho em andamento (proteger o trabalho, publicar, a Mariana entrar,
   medir), com as funções novas guardadas numa branch até haver 3 semanas de uso dos dois.
5. Dos 35 achados de UX, só o `A09` entra antes, e ele já está corrigido no stage. O resto espera o teste de 5 minutos
   com a Mariana dizer a ordem. O `A07` cai, porque a importação de extrato nunca foi usada no banco real.

---

## 2. Fatos (Observar)

Divididos por camada (MECE): uso · entrega · código · produto · segurança · app antigo.

### 2.1 Uso real (banco, 12/11)

| # | Fato | Fonte |
|---|---|---|
| U1 | 1 família, 1 membro, 1 perfil. O convite criado em 09/10 nunca foi aceito | contagem em `households`, `household_members`, `household_invites` |
| U2 | 37 lançamentos, todos criados em outubro (o último em 08/10, dia da importação do histórico), com competência de 03 a 10/2026. **Nenhum criado em 30 dias.** Nenhum por importação de extrato (`import_id`), nenhum por fixo (`recorrente_id`) | `lancamentos` por mês de `created_at` |
| U3 | Planejar: 0 fixos, 0 metas, 0 contas, 0 transferências, 1 provisão, 23 linhas de orçamento. Projetos: 1 (de 08/10), 0 etapas, 0 fornecedores. Divisão: 0 acertos. Mercado: 1 lista, 2 itens (09/11) | contagens por tabela |
| U4 | Tarefas: 35. Em novembro, 19, sendo 18 no mesmo minuto (10/11, 20h11 de Brasília) | `tarefas` por minuto de `created_at` |
| U5 | Auditoria: quase tudo na semana de 09/11, 1 ator: 19 tarefas criadas e 47 editadas, 17 lançamentos editados, 8 etapas criadas e apagadas, 1 projeto apagado | `auditoria` por semana, tabela e ação |
| U6 | `termos_aceites` está vazia com a 0019 aplicada: a única conta tem o aceite só nos metadados | contagem |

### 2.2 Entrega

| # | Fato | Fonte |
|---|---|---|
| E1 | `main` está 46 commits à frente de `origin/main`; o último push foi em 08/10 | `git branch -vv`, `git log -1 origin/main` |
| E2 | 126 arquivos no stage (+13.117/−882 linhas), de 09–10/11, sem commit. Os 46 commits sem push somam outras +19.158 linhas em `web/src` | `git diff --cached --stat`, `git diff --shortstat origin/main HEAD -- web/src` |
| E3 | O banco real tem 0001–0022. As 0023–0025 existem só no stage, não aplicadas, e não aparecem no README nem em `docs/` | `list_migrations`, `grep` |
| E4 | O app não está publicado: o README diz "Falta publicá-lo" e não há configuração da Vercel no repositório. O passo 6 do deploy, "na mesma tarde" (proteção de senha vazada), segue desligado | `README.md:402-404`; advisor de segurança de 12/11 |
| E5 | `.env.local` aponta para o banco real e não existe `.env.staging`: os testes manuais escrevem no banco de verdade | `ls web/.env*` |

### 2.3 Código

| # | Fato | Fonte |
|---|---|---|
| C1 | `npm run check` passa: typecheck, lint e 52 arquivos / 790 testes | rodado em 12/11 (7,8 s) |
| C2 | ~24,7 mil linhas em `web/src`, mais ~8 mil de teste | `wc -l` |
| C3 | As telas do stage toleram tabela ausente: Mercado (`compras/page.tsx:401`, `resDespensa.data ?? []`) e convidados (`projetos/[id]/page.tsx:145`, `ausenteNoBanco`) | leitura |
| C4 | O fallback "antes da 0006" segue em `src/lib/household.ts:35-63`, com a 0006 já aplicada | leitura + `list_migrations` |

### 2.4 Produto

| # | Fato | Fonte |
|---|---|---|
| P1 | O stage traz funções novas: Casa (inventário, rotina), Casal (agenda, ideias), despensa + catálogo por código de barras + leitor de câmera, fechar compra, convidados do casamento, simuladores de viagem e de imóvel, regime de bens, botão de ações rápidas e uma **barra nova**: Início · Finanças · Mercado · Casa · Casal | `git diff --cached --stat`; `TabBar.tsx:29-38`; cabeçalho da `0023` |
| P2 | Nenhuma decisão registrada depois de 04/11 cobre essas funções nem a barra nova. A barra responde à `D1` da auditoria (ordem do menu) e substitui a regra de 03/11 (menu montado pelos módulos ativos) sem registro | `grep` de datas em `VISAO_PRODUTO.md`, `NAVEGACAO_E_EXPERIENCIA.md`, `README.md` |
| P3 | O stage também corrige achados: pelo menos o `A09` (onboarding sem modo pré-escolhido, `OnboardingForm.tsx`) | `git diff --cached` |
| P4 | Regra do roteiro: "Cada fase só começa com a anterior em uso real". Aceite da Fase 0: "os dois entram pelo celular; Início carrega; números do mês conferem com a planilha" | `VISAO_PRODUTO.md` §6 |
| P5 | Os sinais de "está funcionando" estão definidos (lançar < 15 s, ≥ 3 de 4 semanas com acesso, 0 "não bate") mas nunca foram medidos; "como medir o uso" (`D3`) segue em aberto | `MOTOR_E_PSICOLOGIA.md` §8; `AUDITORIA_LEIS_UX.md` §8 |

### 2.5 Segurança e dado

| # | Fato | Fonte |
|---|---|---|
| S1 | Advisor: 9 funções `security definer` executáveis por quem está logado. É o esperado pelo desenho (RPCs de convite e família, e os helpers da RLS, com checagem de `auth.uid()`). A proteção de senha vazada está desligada (exige plano Pro) | advisor de 12/11; `SEGURANCA.md` §6.5 |
| S2 | Passos do dono em aberto: fechar o cadastro público (§6.2), rotacionar a secret key que foi colada em conversa (§6.3), backup — sem plano pago não há restauração a um ponto no tempo (§6.6) | `SEGURANCA.md` §6 |
| S3 | O projeto Supabase já ficou pausado e teve de ser restaurado (antes de 05/11) | registro da sessão de 05/11 |

### 2.6 App antigo

| # | Fato | Fonte |
|---|---|---|
| G1 | O `Código.gs` segue em produção e não é tocado pela migração | `CLAUDE.md` |

### 2.7 Hipóteses

| # | Hipótese | Por quê | Como testar | Status |
|---|---|---|---|---|
| H1 | O app nunca foi publicado | E4 | olhar o painel da Vercel | a confirmar |
| H2 | O dinheiro do casal continua indo para a planilha do app antigo | U2 + G1 | data da última linha de LANCAMENTOS na planilha | a confirmar |
| H3 | A atividade de 09–11/11 no banco foi teste de desenvolvimento, não uso | U4, U5: 18 tarefas no mesmo minuto; projeto e etapas criados e apagados | perguntar a quem testou | a confirmar |
| H4 | "O Mercado quebra no banco real sem a 0023" | o stage consulta `pantry_items` | leitura do código (C3) | **derrubada** |

---

## 3. Leitura (Orientar)

### 3.1 RCA — 5 porquês

**Sintoma:** nenhum lançamento em 35 dias; a Mariana nunca entrou.

1. **Por quê?** Só o Afonso tem conta e ninguém lança no app novo. [fato U1, U2]
2. **Por quê?** Não há um endereço que abra no celular: o app não foi publicado. [fato E4; `H1`]
3. **Por que não foi publicado em 5 semanas?** Os passos que faltam são de painel e só o dono pode dar (README "Colocar
   no ar", `SEGURANCA.md` §6), e o tempo foi para funções novas: 46 commits e ~13 mil linhas desde 08/10. [fato E1, E2]
4. **Por que as funções novas passaram na frente?** Construir é rápido (agentes em paralelo; "50 agentes" em 03/11,
   `VISAO_PRODUTO.md` §6) e aparece como progresso; publicar não gera tela. [hipótese]
5. **Por que nada segurou?** A regra "só com a anterior em uso real" (P4) não tem medida nem momento de conferência: os
   sinais de `MOTOR_E_PSICOLOGIA.md` §8 nunca foram medidos (P5) e o aceite da Fase 0 nunca foi checado. [fato]

**Causa raiz:** a regra de uso existe só como frase. **Correção nesse elo:** uma medida simples de uso, olhada antes de
começar qualquer fase ou função (O4, consulta no Anexo), e a Fase 0 como único trabalho em andamento até o aceite.
**Contenção:** nenhuma no dado (não há número errado saindo); o que está em risco é trabalho e tempo.
**Prevenção:** a regra vai para o `CLAUDE.md`, para que qualquer sessão de agente esbarre nela (decisão 5).

### 3.2 Ishikawa — "o app não chega ao uso real"

- **Método:** a regra do roteiro sem medida [fato P4, P5]; trabalho acumulado sem commit em lotes de 100+ arquivos
  [fato E2]; migração colada à mão no SQL Editor + `migration repair` [fato `CLAUDE.md`].
- **Máquina:** sem publicação [fato E4; `H1`]; plano gratuito, que já pausou e não restaura a um ponto no tempo
  [fato S2, S3].
- **Material:** só 37 lançamentos no banco [fato U2]; teste e uso no mesmo banco [fato E5; `H3`].
- **Mão de obra:** uma pessoa decide e opera tudo; várias sessões e ferramentas mexendo em paralelo (`VISAO_PRODUTO.md`
  §6, 04/11) [fato]; a Mariana nunca usou [fato U1].
- **Medida:** 790 testes de código e nenhuma medida de uso [fato C1, P5]. ← **a mais provável, junto com Máquina.**
- **Meio:** o uso real é no iPhone (princípio P4) e o app só roda em `localhost` [fato E4].

### 3.3 SWOT cruzada (o app hoje)

- **Forças:** base testada (C1); RLS, auditoria e erros visíveis (`SEGURANCA.md` §3); o "durante" dos fluxos bem
  resolvido (`AUDITORIA_LEIS_UX.md` §1); decisões rastreáveis até 04/11.
- **Fraquezas:** nenhum uso real (U1–U3); nada publicado (E4); trabalho só no disco (E1, E2); 3 migrações sem aplicar
  e sem doc (E3); funções sem decisão escrita (P2).
- **Oportunidades:** a planilha ainda funciona e serve de gabarito para o aceite da Fase 0 (G1); o teste de 5 minutos
  é barato (`MOTOR_E_PSICOLOGIA.md` §8); 25 dos 35 achados de UX custam esforço P.
- **Ameaças:** perda de trabalho; banco sem backup e que pausa; secret key não rotacionada (S2); o primeiro acesso da
  Mariana cair num app grande e confuso, que a auditoria chama de "o evento mais caro do app inteiro".

| Cruzamento | Ação |
|---|---|
| Força × oportunidade | Usar os testes e a planilha para provar rápido que "os números do mês conferem" (aceite da Fase 0) |
| Força × ameaça | Com a base testada, dá para commitar e publicar agora sem medo |
| Fraqueza × oportunidade | Publicar e fazer o teste de 5 minutos com a Mariana **antes** de qualquer função nova |
| Fraqueza × ameaça (maior risco) | Push hoje, backup do banco e rotação da chave, antes de mais um dia de trabalho |

### 3.4 BCG das áreas (uso de 30 dias; amostra de 1 pessoa)

| Área | Uso em 30 dias | Quadrante | Leitura |
|---|---|---|---|
| Lançar · Extrato · Início | 0 lançamentos | núcleo | não é abacaxi: é o produto; o problema é adoção |
| Tarefas | 19 criadas, 47 edições | interrogação | único movimento, mas 18 no mesmo minuto (`H3`) |
| Mercado | 2 itens | interrogação | |
| Planejar | 0 fixos, 0 metas | abacaxi pelo número | sem uso desde a importação |
| Projetos | 1 projeto antigo, 0 etapas | abacaxi pelo número | o motor (0021/0022) ainda não foi usado de verdade |
| Divisão | 0 acertos | abacaxi pelo número | só faz sentido com 2 pessoas |
| Casa, Casal, despensa, convidados, simuladores | sem tabela no banco | interrogação pura | nunca medidos |

**Leitura:** não há estrela nem vaca leiteira. Nenhuma área tem uso que justifique investir mais nela; o investimento
certo é levar o núcleo (lançar + Início) ao uso diário. Os "abacaxis" não devem ser cortados agora: nunca tiveram
chance (sem a Mariana e sem publicação). A janela de avaliação começa na publicação.

---

## 4. Opções e decisão recomendada (Decidir)

### 4.1 Oportunidades (MECE, sem duplicata)

F×G como em `AUDITORIA_LEIS_UX.md`; nos itens de operação, F é quantas vezes o risco pode morder.

| # | Oportunidade | Liga com | F×G | Esforço |
|---|---|---|---|---|
| O1 | **Proteger o trabalho:** push da `main`; commitar o stage inteiro numa branch própria e enviá-la | E1, E2 | D×A = 12 (cada dia exposto) | P |
| O2 | **Publicar (Fase 0):** Vercel, variáveis, Auth (URLs, templates, confirmar e-mail), teste no iPhone | E4; Fase 0 do roteiro | D×A = 12 | M (painel, Afonso) |
| O3 | **Preparar o 1º acesso da Mariana:** levar o `A09` (já corrigido no stage) para a `main`; criar a conta dela pelo painel e fechar o cadastro público | `A09`; S2 | P0 pela auditoria | P |
| O4 | **Medir o uso:** consulta semanal de contagens (Anexo) + teste de 5 minutos quinzenal; vira a regra de entrada das fases | P5; `D3` | — (é a regra) | P |
| O5 | **Decidir o destino do stage** de 09–10/11 (funções, 0023–0025, barra nova) | P1, P2, E3 | — (decisão) | P para decidir · G para entrar |
| O6 | **Separar teste de uso:** desenvolvimento no Supabase local (já instalado), banco real só para uso | E5; `H3` | S×A = 9 | P |
| O7 | **Rede de segurança do dado:** `pg_dump` + uma restauração testada; rotacionar a secret key | S2, S3 | R×A = 3 (raro, sem volta) | P |
| O8 | **UX:** lote 1 (só CSS: `A13`–`A19`) e lote 2 (falha e desfazer: `A01`–`A05`) | `AUDITORIA_LEIS_UX.md` §4 | até D×A = 12 | P–M |
| O9 | **Números:** `A06`, `A08` | lote 3 da auditoria | M×A = 6 | P |
| O10 | **Arrumação:** tirar o fallback da 0006 (C4); o `CLAUDE.md` diz que o `web/` não tem testes (tem 790); README sem 0023–0025; o aceite da única conta ir para `termos_aceites` (U6) | C4, E3, U6 | R×B | P |

**`A07` (importação duplica o digitado) sai da fila** até alguém importar um extrato: nenhum lançamento veio de
importação (U2).

### 4.2 Eisenhower

| | Urgente | Não urgente |
|---|---|---|
| **Importante** | **Agora:** O1, O2, O5 (decidir) | **Agendar:** O3 (junto do O2), O7 (esta semana), O6, O8 e O9 depois do teste com a Mariana |
| **Não importante** | **Automatizar ou passar adiante:** O4 (consulta pronta, 1 min por semana), O10 (um agente faz) | **Pausar:** funções novas, L2, P5, P6, K3 em diante, e o `A07` até haver uso |

### 4.3 Matriz de decisão — o que fazer nas próximas 2 semanas

**Pesos** (definidos antes das notas): valor para o casal hoje (P1, P3) 30% · aprender com uso real (regra do
roteiro) 25% · risco de perder trabalho ou dado 20% · esforço 15% · poucas funções (P6) 10%.

| Opção | Valor | Aprender | Risco | Esforço | P6 | Total |
|---|---|---|---|---|---|---|
| A · Seguir construindo (aplicar 0023–0025, terminar Casa, Casal e convidados) | 2 | 1 | 1 | 2 | 1 | 1,45 |
| **B · Fase 0 primeiro** (O1 → O2 → O3 → O4; funções novas guardadas) | 4 | 5 | 5 | 4 | 5 | **4,55** |
| C · Polir a UX (O8) antes de publicar, depois publicar | 3 | 2 | 3 | 3 | 4 | 2,85 |

**Notas que decidem:** A tem risco 1 (mais 3 migrações num banco sem backup e mais código só no disco); C tem
aprender 2 (polir sem uso é palpite sobre o que dói); B tem valor 4, e não 5, porque publicar não melhora nenhuma tela.
**Sensibilidade:** B vence mesmo com qualquer peso cortado pela metade, porque está à frente em todos os critérios.

### 4.4 Custo-benefício (B × C)

| | Custo | Benefício |
|---|---|---|
| **B** | 1 tarde do Afonso no painel (os 6 passos do README) + ~1 h de git e do `A09`; custo variável R$ 0 nos planos atuais | destrava o critério de todas as fases; a Mariana entra; os números são conferidos com a planilha; acaba o risco de perder 5 semanas de trabalho |
| **C** | algumas horas (os lotes 1–2 tocam actions, então passam pelo `revisor-seguranca`) | real, mas para quem ainda não usa; a ordem certa dos lotes sai do teste com a Mariana |

B se paga no primeiro dia; C rende mais **depois** de B.

### 4.5 Campo de forças — publicar e passar a usar

| A favor | Força | Contra | Força |
|---|---|---|---|
| Base testada (C1) | 4 | Passos de painel que só o Afonso pode dar | **5** |
| Passo a passo pronto (README "Colocar no ar") | 4 | Stage enorme misturando correção e função nova | 4 |
| App já instalável (PWA) | 3 | Vontade de construir a próxima função | 4 |
| A planilha como gabarito | 3 | Dúvida sobre o que a Mariana vai ver (barra nova?) | 3 |

**Ação sobre a maior força contrária:** juntar todos os passos de painel (README "Colocar no ar" + `SEGURANCA.md` §6,
itens 2, 3 e 5) numa lista única, com os valores das variáveis já gerados, para resolver numa sessão só. O resto (git,
`A09`, consulta de uso) fica pronto antes.

---

## 5. Riscos e plano (Agir)

### 5.1 Pré-mortem — "é fevereiro de 2027 e a Fase 0 fracassou"

| Como fracassou | Prob. | Impacto | O que no plano evita | Muda o plano? |
|---|---|---|---|---|
| O disco falhou antes do push | baixa | altíssimo | T1 e T2 hoje | sim: vira o 1º passo |
| A Mariana criou uma família nova por engano e ficou de fora | média | alto | `A09` na `main` antes do convite; conta dela criada pelo painel | sim: T5 antes de T9 |
| A Mariana abriu, viu 5 abas e módulos vazios, números diferentes da planilha, e desistiu | média | alto | publicar a versão enxuta (decisão 2) e conferir o mês com a planilha antes (T10 antes de T11) | sim |
| Cadastro ou recuperação de senha deram erro em produção (faltou `SITE_URL` ou `RECOVERY_COOKIE_SECRET`) | média | médio | teste de fumaça dos 4 fluxos (T8) antes de chamar a Mariana | não, já está no README |
| Aplicar a 0023–0025 junto com a publicação falhou no SQL Editor (como a 0021) | média | médio | não aplicar junto: a `main` publicada casa com 0001–0022 | sim: decisão 2 |
| O projeto pausou ou perdeu dado, sem backup | baixa | alto | T3 antes de começar o uso real | não |
| Voltamos a construir e o uso não aconteceu de novo | **alta** | alto | regra com medida (T12, decisão 5) | sim: a regra vai para o `CLAUDE.md` |

### 5.2 Caminho crítico

| # | Tarefa | Quem | Depende de | Duração | Crítico? |
|---|---|---|---|---|---|
| T1 | Push da `main` | Claude, com o ok do Afonso | — | 5 min | sim |
| T2 | Commitar o stage inteiro numa branch própria e enviá-la | Claude | — | 15 min | não |
| T3 | `pg_dump` do banco real + restauração testada no banco local | Claude + senha do banco | — | 30 min | não |
| T4 | Rotacionar a secret key (`SEGURANCA.md` §6.3) | Afonso, painel | — | 10 min | não |
| T5 | Levar o `A09` para a `main` e passar no `revisor-seguranca` | Claude | T1 | ≤ 1 h | não (termina antes do T8) |
| T6 | Projeto na Vercel, variáveis, região | Afonso, painel | T1 | 1 h | sim |
| T7 | Supabase Auth: URLs, templates, confirmar e-mail | Afonso, painel | T6 | 30 min | sim |
| T8 | Teste de fumaça no iPhone: cadastro, login, recuperação, lançar | Afonso | T5, T7 | 30 min | sim |
| T9 | Conta da Mariana pelo painel + convite; fechar o cadastro público | Afonso | T8 | 15 min | sim |
| T10 | Conferir o mês do app com a planilha | Afonso | T8 | 30 min | não |
| T11 | Teste de 5 minutos com a Mariana (`MOTOR_E_PSICOLOGIA.md` §8) | Afonso + Mariana | T9, T10 | 15 min | sim |
| T12 | Consulta de uso semanal (Anexo) por 3 semanas | Claude, 1 min por semana | T11 | 3 semanas | sim |

**Caminho crítico:** T1 → T6 → T7 → T8 → T9 → T11 → T12. Quase todo ele é passo humano: o código não é o gargalo.

### 5.3 Critério de "funcionou"

| Passo | Sinal |
|---|---|
| T1–T2 | `git log origin/main..main` vazio; a branch do stage no GitHub; `git status` limpo na `main` |
| T3 | arquivo do dump + restauração local com as mesmas contagens |
| T8 | os 4 fluxos de ponta a ponta no iPhone |
| Fase 0 | os dois entram pelo celular e o mês confere com a planilha (aceite do roteiro) |
| T12 (a regra de entrada) | 3 semanas seguidas com lançamentos das **duas** pessoas, lançar < 15 s, 0 "não bate com o banco" |

Depois disso: O8 na ordem que o teste de 5 minutos mostrar; então decidir, com dado, o que do stage entra na `main`.

---

## 6. Decisões para o Afonso

1. **Fase 0 como único trabalho em andamento** até o aceite, com as funções novas guardadas. *Recomendo: sim.*
2. **O stage de 09–10/11:** (a) guardar tudo numa branch, levar para a `main` só as correções (ao menos o `A09`) e os
   documentos (`LEIS_UX.md`, `AUDITORIA_LEIS_UX.md`, `CLAUDE.md`, a skill), e publicar a `main`, que casa com o banco
   (0001–0022); ou (b) aplicar 0023–0025 e publicar tudo. *Recomendo (a):* menos risco no 1º acesso e no banco, e nada
   se perde.
3. **Barra nova** (Início · Finanças · Mercado · Casa · Casal) × regra de 03/11 (menu pelos módulos ativos): decidir
   depois do teste de 5 minutos, com o que a Mariana fizer. *Recomendo: publicar com a barra da `main`.*
4. **Banco de teste:** desenvolvimento no Supabase local e banco real só para uso, a partir da publicação (o
   `.env.local` passa a apontar para o local depois do T8). *Recomendo: sim.*
5. **Regra de entrada no `CLAUDE.md`:** "nova função ou fase só com 3 semanas de uso dos dois, medido pela consulta
   semanal". *Recomendo: sim:* é a correção da causa raiz.
6. **Confirmar as hipóteses `H1`–`H3`** (publicação, planilha, atividade de 09–11/11): três respostas curtas que podem
   mudar a ordem acima.

---

## Anexo — consulta de uso (só contagens)

Roda no SQL Editor ou pelo MCP, só leitura. Não traz valor, descrição nem nome.

```sql
select date_trunc('week', created_at)::date as semana,
       count(*)                   as lancamentos,
       count(distinct created_by) as pessoas,
       count(*) filter (where import_id is not null)     as importados,
       count(*) filter (where recorrente_id is not null) as de_fixo
from lancamentos
where created_at > now() - interval '8 weeks'
group by 1
order by 1;
```

Regra de leitura: semana com `pessoas = 2` e lançamentos acima de zero conta como "em uso". Três seguidas liberam a
próxima fase.
