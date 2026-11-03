# Plano de profissionalização — app FundoAmado (web)

> Documento de trabalho para o agente que edita o código (Claude no VS Code).
> Origem: auditoria feita em 21/09/2026 navegando em `http://localhost:3000` e lendo `web/src`.
> Execute **uma fase por vez**, na ordem. Ao terminar cada fase: `npm run typecheck`, `npm run lint`, teste manual das telas afetadas e **um commit por fase**.

---

## Regras para o agente

1. **Nunca editar uma migration que já foi aplicada no banco.** Mudança de schema = nova migration numerada (`0007_...sql`, `0008_...sql`).
2. Toda migration nova é testada primeiro no **Supabase de staging** (`npm run dev:staging`, arquivo `.env.staging`). O Afonso aplica no banco real depois de validar.
3. Não travar nada em "2 pessoas": o limite da família é dado (`households.max_members`), nunca número fixo no código.
4. Privacidade continua valendo: o que é do Casal é compartilhado; o que é individual só o dono vê (RLS via `can_see_resp`). Toda tabela nova com responsável segue o mesmo padrão.
5. Mensagem para o usuário sempre em português e **nunca** texto cru do banco (nome de tabela/constraint). Usar `msgErro()`.
6. Antes de apagar arquivo ou dependência, confirmar com `grep` que não há uso.
7. No fim de cada fase, escrever no final deste arquivo (seção "Registro de execução") o que foi feito e o que ficou pendente.

---

## Fase 0 — Proteger o que já existe (bloqueante)

**Problema:** 53 arquivos sem commit (inclui migrations 0003–0006, módulos Projetos e Tarefas). O último commit é da Fase 3. O banco local não tem as migrations 0004+ (`/projetos` mostra *"Could not find the table 'public.projetos'"*).

- [x] Revisar `git status` e fazer commit do trabalho atual (pode ser em 2–3 commits temáticos: privacidade 0003, projetos 0004, tarefas 0005, convites 0006).
- [ ] Não versionar `Untitled-1.md` da raiz (perguntar ao Afonso se pode apagar ou mover).
- [x] Corrigir `.gitignore` do `web`: hoje `.env*` também ignora `.env.local.example`. Trocar por:
  ```
  .env*
  !.env.local.example
  !.env.staging.example
  ```
  e versionar os exemplos (sem chaves reais).
- [ ] Adotar controle de migrations com **Supabase CLI** (`supabase/migrations` já está no formato certo): documentar no README como aplicar em staging e em produção e como saber quais já rodaram.
- [ ] Preparar a lista de passos para o Afonso aplicar 0003 → 0006 no staging, validar e depois no banco real.

**Aceite:** `git status` limpo; README explica o fluxo de migrations; staging com todas as migrations; `/projetos` abre sem erro.

---

## Fase 1 — Parar de esconder erros (crítico para app financeiro)

**Problema:** várias páginas leem só `{ data }` e ignoram `error`. Se o banco falha, a tela mostra **R$ 0,00 / "nenhum lançamento" / "nenhuma tarefa"** como se fosse verdade. Confirmado em `/tarefas` (tabela não existe e a tela diz "Nenhuma tarefa em aberto").

Arquivos com o padrão (conferir todos com `grep -rn "{ data" src/app`):
- `src/app/(app)/dashboard/page.tsx`
- `src/app/(app)/historico/page.tsx`
- `src/app/(app)/orcamento/page.tsx` (3 abas)
- `src/app/(app)/tarefas/page.tsx`
- `src/app/(app)/projetos/page.tsx` e `projetos/[id]/page.tsx`

Tarefas:
- [x] Criar helper único, ex. `src/lib/consulta.ts`, que recebe o resultado do Supabase e **lança erro** se `error` existir (deixa o `error.tsx` do Next tratar) — ou retorna `{ data, erro }` padronizado.
- [x] Criar `src/app/(app)/error.tsx` (boundary) com mensagem amigável + botão "Tentar novamente", e detalhes técnicos só em desenvolvimento.
- [x] Remover o aviso específico "migration 0004 ainda não foi aplicada" de `projetos/page.tsx` (vira o boundary genérico).
- [x] Trocar **todas** as 27 ocorrências de `falha(error.message)` / `error: error.message` em `orcamento/actions.ts`, `projetos/actions.ts` e `tarefas/actions.ts` por `msgErro(error, "<mensagem genérica>")`.

**Aceite:** desligar a internet / apontar para tabela inexistente mostra erro claro, nunca zeros; nenhuma mensagem em inglês do Postgres chega à tela.

---

## Fase 2 — Autenticação

Arquivos: `src/proxy.ts`, `src/lib/supabase/*`, `src/app/login/*`, `src/app/cadastro/page.tsx`, `src/app/esqueci-senha/page.tsx`, `src/app/redefinir-senha/page.tsx`, `src/app/auth/confirm/route.ts`, `src/app/onboarding/*`, `src/lib/household.ts`, `src/components/LogoutButton.tsx`.

O que já está bom (manter): middleware protegendo rotas; `/auth/confirm` verificando `token_hash` no servidor; proteção de open-redirect no `next`; `validarSenha()` compartilhado.

- [x] **Unificar o paradigma:** login, cadastro, esqueci-senha e redefinir-senha hoje chamam Supabase direto do navegador; onboarding usa server actions. Migrar os 4 para **server actions** (`src/app/(auth)/actions.ts`) com `useActionState`, mesmo formato de retorno e mesmo tratamento de erro.
- [x] **Extrair componentes repetidos** (as 5 telas repetem a mesma casca): `AuthCard` (login-screen + card + título/subtítulo), `CampoEmail`, `MensagemErro`, `BotaoEnviar`. Opcional: agrupar em route group `src/app/(auth)/`.
- [x] **Erro de e-mail já cadastrado:** hoje usa `message.includes("already registered")`, que é frágil e, com confirmação de e-mail ligada, o Supabase responde sucesso para e-mail existente (proteção contra enumeração). Tratar por `error.code` (`user_already_exists`) e, no caso de sucesso "falso", manter a mensagem neutra "Se o e-mail for novo, enviamos um link".
- [x] **Redirects coerentes:** cadastro usa `emailRedirectTo: /dashboard` e recuperação usa `redirectTo: /redefinir-senha`, mas o fluxo real passa por `/auth/confirm?token_hash=...&type=...&next=...`. Padronizar: cadastro → `next=/onboarding`; recuperação → `next=/redefinir-senha`. Documentar no README o texto exato dos templates de e-mail do Supabase (Confirm signup e Reset password) — **o Afonso precisa conferir no painel**.
- [x] **Alterar senha logado:** `/redefinir-senha` é acessível a quem já está logado e troca a senha sem pedir a atual. Manter essa rota só para o fluxo de recuperação (exigir que a sessão venha de um link de recovery ou restringir por flag) e criar **`/conta`** com: nome de exibição, e-mail, alterar senha (pedindo a senha atual via `signInWithPassword` antes do `updateUser`), sair.
- [x] **Menos chamadas de autenticação por página:** hoje `auth.getUser()` roda no middleware, em `getHouseholdContext` e em `salvarNomeExibicao`. Avaliar `supabase.auth.getClaims()` (valida o JWT localmente) nas páginas/actions, mantendo `getUser()` no middleware. `salvarNomeExibicao` deve reaproveitar o client/usuário em vez de criar outro.
- [ ] **`getHouseholdContext`:** remover o fallback "antes da 0006" (`households(*)` e `max_members ?? 2`) depois que a 0006 estiver aplicada — selecionar `households(name, max_members)`. **Adiado**: a 0006 ainda não está confirmada aplicada no banco real (Fase 0 continua pendente nesse ponto); remover o fallback agora quebraria `getHouseholdContext` nesse banco.
- [x] **Logout** via server action (limpa cookie no servidor) em vez de só no client.
- [ ] Preparar para público (pode ficar como tarefa aberta): rate limit/captcha no cadastro (Supabase tem captcha nativo), página de Termos e Política de Privacidade (LGPD), confirmação de e-mail obrigatória. **Não implementado** — ações de painel/conteúdo jurídico, do Afonso.

**Aceite:** os 4 fluxos (cadastrar → confirmar e-mail → onboarding; login; esqueci senha → link → nova senha; alterar senha logado) testados de ponta a ponta no staging. **Não testado ao vivo** — ver registro de execução.

---

## Fase 3 — Código duplicado e código morto

**Duplicado:**
- [x] `interface ActionResult` definida em 4 lugares (`orcamento/actions.ts`, `projetos/actions.ts`, `tarefas/actions.ts`, + `LancamentoActionState`/`OnboardingState` no mesmo formato) → um tipo só em `src/lib/actions.ts`. `AuthState`/`ContaState` (Fase 2, não existiam quando esse item foi escrito) agora `extends ActionResult` também. `convite-actions.ts` ficou de fora — ver registro.
- [x] `revalidarProjetos()` duplicada em `lancamentos/actions.ts` e `projetos/actions.ts` → mover para `src/lib/actions.ts`.
- [x] ~40 leituras manuais `String(formData.get("x") ?? "").trim()` → helpers `texto()`, `numero()` e `opcional()` (não `data()` — colidiria com o `data` de `const { data, error } = ...`, usado em toda leitura do Supabase) em `src/lib/form.ts`. Aplicados em `orcamento`/`projetos`/`tarefas`/`lancamentos`; em `parseFormInput` (lancamentos) só nos campos cujo default original já era `""`/`0` — ver registro, achei 3 diferenças de comportamento tentando aplicar nos outros.
- [x] "Sessão inválida." repetido 7× → wrapper `comContexto()` em `src/lib/actions.ts`, aplicado em todas as actions de `orcamento`/`projetos`/`tarefas` e em `criarLancamento`/`editarLancamento`. `excluirLancamento`/`marcarComoPago` (retornam `void`, não `ActionResult`) e `convite-actions.ts` ficaram de fora — ver registro.
- [x] `lerEscopo` (eu/casal) e `RespFields` fazem a mesma coisa em módulos diferentes → **não unificado, decisão registrada**: não fazem a mesma coisa. `RespFields`/`lerResponsavel` (orçamento) dividem por percentual (`split_pct`); `EscopoField`/`lerEscopo` (projetos/metas) são binários Casal/individual, sem percentual — tabelas diferentes, sem essa coluna. Forçar uma função só faria uma das duas perder uma capacidade real ou ganhar uma que não usa.

**Morto / desnecessário:**
- [x] `src/components/PlaceholderPane.tsx` — nenhum uso. Apagado.
- [x] `public/file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` — template do Next, sem uso. Apagados.
- [x] **Tailwind** removido (`tailwindcss`, `@tailwindcss/postcss`, `@import`, `postcss.config.mjs`). Antes de remover, conferi que nada dependia do preflight: `box-sizing: border-box` e o reset de `html, body` já existiam soltos no `globals.css`, independentes do Tailwind; não há `<ul>/<ol>/<img>` no app; todo `<button>`/`<select>`/`<Link>` tem classe própria (os sem `className` na mesma linha tinham na linha seguinte); os 4 `<Link>` "nus" caem dentro de `.login-switch`, que já estiliza `a` explicitamente. Confirmado no CSS final buildado: zero variáveis `--tw-*`, zero menção a "tailwind". **Não tive como conferir visualmente** (sem navegador/screenshot disponível) — se algo parecer errado no app, esse é o primeiro lugar a suspeitar.
- [ ] Após Fase 0, remover todo comentário/código de compatibilidade "antes da migration X". **Adiado**: a 0006 ainda não está confirmada aplicada no banco real (mesma pendência da Fase 0/2).
- [x] Pastas de ferramentas de IA na raiz — já estavam no `.gitignore` da raiz desde antes desta sessão (achado na Fase 0).

**Estilo:**
- [ ] 167 `style={{...}}` inline nos componentes. **Não feito** — ver registro (diff grande, só cosmético, sem verificação visual disponível).
- [x] Padronizar nomes: rota `/historico` → `/lancamentos` (a página moveu pra `src/app/(app)/lancamentos/page.tsx`, sem conflito porque essa pasta só tinha `novo/` e `[id]/editar/`); rótulo "Contas" → "Lançamentos"; "Planej." → "Planejamento". Adicionado `text-overflow: ellipsis` no rótulo da tab bar (mobile) pros nomes mais longos não quebrarem linha.

**Qualidade mínima:**
- [x] Testes (Vitest 3.2.7 — a 5.x mais nova exige `@types/node` acima do `^20` que o projeto já fixa; não subi essa dependência à toa) para `src/lib/*` puros: `lancamentos.ts` (parcelas, validação), `periodo.ts`, `format.ts`, `senha.ts`. 37 testes, todos passando.
- [x] Script `npm run check` = typecheck + lint + test.

**Aceite:** `grep` não encontra os itens mortos; nenhuma lógica de form/sessão duplicada nas actions; testes passando.

---

## Fase 4 — Núcleo de produto: Itens, Cotações e Pagamentos

**Visão (palavras do Afonso):** o app precisa servir para um casal ou uma pessoa planejar **projetos** — viagem, casamento, reforma, imóvel, finanças. Em todos existe a mesma necessidade: *"vou comprar uma cama, peguei três orçamentos de três lojas diferentes, isso tem que estar mapeado"*; *"no casamento, quanto o buffet está cobrando?"*.

**Decisão de arquitetura:** não criar um módulo de cotação para cada tipo de projeto. Criar **um motor genérico** usado por todos:

```
Projeto (tipo: casamento | reforma | viagem | imovel | livre)
 └─ Item            ex.: "Buffet", "Cama do quarto", "Hotel em Lisboa"
     ├─ valor_previsto
     ├─ categoria / ambiente / dia (opcional, depende do tipo)
     └─ Cotações     loja/fornecedor, valor, condições (à vista/parcelado), prazo,
         │           link, observação, anexo (fora da v1), status
         │           status: em_analise | escolhida | descartada
         └─ (escolhida) → Contratação → Pagamentos (lançamentos ligados ao item)
```

Migration nova (ex. `0007_itens_cotacoes.sql`):
- [ ] Tabela `fornecedores` (household_id, nome, contato, telefone, site, observação) — reaproveitável entre projetos.
- [ ] Tabela `projeto_itens` (projeto_id, nome, valor_previsto, categoria_id opcional, grupo/ambiente opcional, status: pendente | cotando | contratado | pago, ordem).
- [ ] Tabela `cotacoes` (item_id, fornecedor_id, valor_total, forma/condições, n_parcelas, validade, link, obs, status). Regra: **no máximo uma cotação `escolhida` por item** (índice único parcial).
- [ ] `lancamentos.projeto_item_id` (FK opcional) para ligar pagamentos ao item.
- [ ] RLS no mesmo padrão de `projetos` (herda escopo Casal/individual do projeto).
- [ ] Ao marcar cotação como escolhida: opção de **gerar os lançamentos/parcelas** (reusar `gerarParcelas` de `src/lib/lancamentos.ts`) com status "Pendente".
- [ ] Divisão entre pessoas: seguir o modelo de rateio já decidido (tabela filha lançamento → membro → valor), implementado na fase de acerto de contas. Não inventar outro modelo aqui.

Telas:
- [ ] Projeto → lista de itens com colunas **Previsto | Melhor cotação | Contratado | Pago** e totais do projeto.
- [ ] Item → **comparação lado a lado** das cotações (destacar a mais barata; botão "Escolher").
- [ ] Cadastro rápido de cotação (celular primeiro: valor + loja + link em 3 campos).
- [ ] Indicadores do projeto: orçamento total × contratado × pago × falta pagar; itens sem cotação.

**Aceite:** caso "cama com 3 orçamentos" e "buffet do casamento" funcionam de ponta a ponta: cadastrar item → 3 cotações → comparar → escolher → parcelas geradas → aparecem em Lançamentos e no total do projeto.

---

## Fase 5 — Módulos específicos por tipo de projeto (em cima da Fase 4)

- [ ] **Casamento:** convidados (nome, lado, grupo, RSVP, nº de acompanhantes, mesa), mesas, lista de presentes, cronograma do dia, checklist por meses antes da data.
- [ ] **Viagem:** roteiro por dia (dia → atividades, horário, local, link), reservas (hotel, voo, carro) como itens com cotações, gastos durante a viagem ligados ao projeto, divisão entre as pessoas.
- [ ] **Reforma:** ambientes (cada item pertence a um ambiente), materiais × mão de obra, diário de obra (fora da v1 se precisar cortar).
- [ ] **Imóvel:** simulação de entrada/financiamento e comparação de imóveis (reusa cotações como "opções").

Cada módulo é uma aba dentro do projeto, habilitada conforme o `tipo`.

---

## Fase 6 — Experiência (UI/UX)

- [x] **Início**: **aditivo por decisão do Afonso** (não substitui os cards de KPI por um resumo de uma linha — risco visual sem navegador pra verificar). Mantidos os cards de KPI, "por categoria", "por responsável" e "recentes"; acrescentados **próximos vencimentos** (7 dias, ancorado em hoje, não no mês navegado), **projetos ativos com barra de progresso** (reusa `Progresso`) e **tarefas da semana**, todos com os estilos já existentes. Card "Convidar" agora só aparece com vaga **e** sem convite pendente (antes era só vaga).
- [x] Estado vazio útil: guia "cadastre contas fixas / crie um projeto / convide seu parceiro" quando o mês, os projetos ativos e as tarefas da semana estão todos vazios. Heurística, não é exata — ver registro.
- [x] Botão "+": `order: -1` no CSS do `.tab-add-wrap` só na media query de desktop — sobe pro topo da sidebar sem mexer no DOM nem no mobile (que mantém a ordem natural, centralizado).
- [ ] Abas do Planejamento: **investigado, não corrigido** — não consegui reproduzir nem confirmar a causa (sem navegador). Ver registro: a análise dos defaults do Next 16 sugere que não deveria mais acontecer.
- [ ] Nome da família: **não dá pra fazer sem migration**. `households` não tem policy de UPDATE (só `create_household`/`accept_invite`, security definer); renomear de verdade precisa de uma RPC nova — mesmo bloqueio da Fase 4. Ver registro.
- [ ] Layout em viewport baixa: **parcialmente investigado**. O corte da sidebar parece já resolvido por um `overflow-y: auto` que já existe no CSS (com comentário exatamente sobre isso); não consegui diagnosticar a "faixa sem fundo" por leitura de código. Ver registro.

---

## Pendências que dependem do Afonso (não do agente)

- Aplicar migrations 0003–0006 no staging e depois no banco real.
- Conferir/ajustar templates de e-mail no painel do Supabase (Fase 2).
- Decidir sobre as pastas de ferramentas de IA na raiz e o `Untitled-1.md`.
- Ligar captcha e confirmação de e-mail no painel do Supabase.

---

## Registro de execução

<!-- O agente preenche ao final de cada fase: data, fase, commits, o que ficou pendente. -->

### Fase 0 — 21/09/2026 — parcial (falta ação do Afonso)

**Feito**
- Commits: `05b72ab` (lançamentos + autenticação + helpers), `c8a2738` (0003 privacidade), `7c5a9c0` (0004 projetos), `4cc9004` (0005 tarefas), `61ff476` (0006 convites), mais um commit de configuração/docs e um de `package-lock.json`. Confirmado por script que os imports locais de cada commit resolvem dentro dele; `typecheck` e `lint` passaram no estado final antes de commitar.
- `.gitignore` do `web` corrigido; `.env.local.example` e `.env.staging.example` versionados (sem chaves; conferido por grep).
- README: query para saber quais migrations já rodaram (`to_regclass`/`to_regprocedure` por migration), fluxo staging → banco real e nota sobre a Supabase CLI.
- `package-lock.json` da raiz (Jest do GAS): só versões de dependências transitivas; `npm test` passou (9 testes) e foi commitado à parte.

**Divergências do plano**
- As ~50 pastas de ferramentas de IA da raiz **já estavam no `.gitignore` da raiz** (não aparecem no `git status`): item da Fase 3 já resolvido.
- Eram 54 itens sem commit (não 53); `web/docs/` (este arquivo) era um deles.
- Commits por tema (5), não um só: arquivos compartilhados não dá para dividir por tema sem `git add -p`, então o primeiro commit reúne as mudanças de lançamentos e autenticação.
- Supabase CLI: **só documentada, não adotada** (exige `supabase login` na máquina do Afonso; procedimento não testado).

**Pendente (Afonso)**
- `Untitled-1.md` (raiz) continua sem versionar: é um texto sobre princípios de IA, sem relação com o app. Apagar ou mover?
- Rodar a query de conferência do README no banco que o app usa e me dizer o resultado; aplicar 0003 → 0006 no staging, validar e só depois no banco real. "`/projetos` abre sem erro" só vale depois disso.

**Achados desta execução para as próximas fases**
- O `npm run build` (Turbopack) falha aqui com 49 erros em `next/font/google` (Inter). Reproduzido com o `title` antigo, então não vem das mudanças; `next build --webpack` passa. Investigar antes de qualquer deploy.
- Fase 4: já existe `projeto_fornecedores` (0004: item, fornecedor, valor, status + RPC `aprovar_fornecedor`). Decidir estender/migrar em vez de criar `cotacoes` em paralelo.
- Numeração: o plano usa `0007` para itens/cotações, mas há uma migration pendente de guardas (`create_household` sem checagem de família existente; `check` em `parcela_total`). Sugestão: `0007` guardas, `0008` itens/cotações.
- O índice único `household_members(user_id)` sugerido pelo revisor impede uma pessoa em duas famílias; depende da decisão sobre "pessoa sozinha + casal".
- `getHouseholdContext` descarta o `error` da query de membros: falha transitória vira "sem família" e manda para o onboarding. Tratar na Fase 1.
- `emailRedirectTo`/`redirectTo` mantidos até conferir o template de e-mail no painel (Fase 2).

### Fase 1 — 22/09/2026 — feita (falta validação end-to-end contra banco real)

**Feito**
- `src/lib/consulta.ts` (`unwrap`): lança erro se `error` existir, senão devolve `data`. Testado
  fora do Next contra os 4 formatos reais de resposta do Postgrest (lista com dado, lista vazia
  sem erro, `maybeSingle` sem linha, e erro de banco) — os 4 se comportam como o esperado.
- `src/app/(app)/error.tsx`: boundary com "Tentar novamente"; mensagem técnica só em
  `NODE_ENV=development`. Segue a doc local (`node_modules/next/dist/docs/.../error.md`): prop
  do callback é `retry`, não `reset` (mudou no Next 16, por isso fui checar antes de escrever).
- `unwrap` aplicado nas 6 páginas do plano (dashboard, histórico, orçamento × 3 abas, tarefas,
  projetos, projetos/[id]) — todas as leituras que antes engoliam `error` com `?? []`/`?? null`.
- Removido o aviso "migration 0004 ainda não foi aplicada" de `projetos/page.tsx`; agora uma
  falha nessa leitura vai pro boundary genérico, como as outras.
- Trocadas **29** ocorrências (27 do plano com nome de variável `error`, mais 2 com nomes
  diferentes — `erroRec`/`erroJa`, mesmo defeito — que a busca do plano não pegava) por
  `msgErro(error, "<mensagem específica da ação>")`. Zero `.message` cru restante nas 3
  actions, conferido por grep.
- `typecheck`, `lint` e `next build --webpack` passam.

**Não verificado (precisa do banco/navegador)**
- O critério de aceite ("desligar a internet / apontar pra tabela inexistente mostra erro
  claro") não foi testado ao vivo: sem staging com as migrations aplicadas, não dá pra forçar
  esse estado no navegador. `unwrap` foi validado isoladamente (acima), mas não o boundary
  renderizado de verdade nem o botão "Tentar novamente".
- `next build` (Turbopack, sem `--webpack`) continua falhando na fonte Inter — já registrado na
  Fase 0, sem relação com esta fase; `--webpack` é o que valida o build aqui.

**Pendente**
- `convites/page.tsx` também tem `{ data }` sem tratamento de erro, mas ficou fora da lista do
  plano para esta fase — não toquei.
- Fase 2 em diante seguem bloqueadas pelas mesmas pendências da Fase 0 (migrations no banco
  real, `Untitled-1.md`).

### Fase 2 — 22/09/2026 — feita (falta validação end-to-end contra banco real)

**Feito**
- `src/app/(auth)/` (route group — não muda URL): login, cadastro, esqueci-senha e
  redefinir-senha viraram server actions em `src/app/(auth)/actions.ts` (`entrar`,
  `cadastrar`, `pedirRecuperacao`, `redefinirSenha`), com `useActionState` e o mesmo
  `AuthState { error, sent? }`. Movidos com `git mv` (histórico preservado).
- `src/components/auth/`: `AuthCard`, `CampoEmail`, `MensagemErro`, `BotaoEnviar`
  (`useFormStatus`) — as 5 telas usam os 4. `PasswordInput` virou não controlado (só
  `defaultValue`, ganhou `name`), pra caber em `<form action>` sem estado React por campo.
  `MensagemErro`/`BotaoEnviar` também são reaproveitados por `/conta`, apesar do nome da
  pasta — considere renomear pra algo mais genérico (`components/form/`) se incomodar.
- Cadastro: `error.code === "user_already_exists"` no lugar de `message.includes(...)`;
  tela de "e-mail enviado" com mensagem neutra (não repete o e-mail digitado, não afirma se
  a conta já existia).
- `next=` dos links de e-mail: cadastro aponta pra `/onboarding` (era `/dashboard`);
  recuperação continua em `/redefinir-senha`. README atualizado com o texto exato dos dois
  templates — **pendente o Afonso colar no painel**.
- **`/conta`** nova (`src/app/(app)/conta/`): nome de exibição (reaproveita
  `salvarNomeExibicao`, movida pra `src/lib/perfil.ts`), e-mail em modo leitura (via
  `getClaims().claims.email`), trocar senha (reautentica com `signInWithPassword` antes do
  `updateUser`), e o botão Sair. Link "Conta" adicionado no header de `(app)`.
- **`/redefinir-senha` deixou de aceitar troca de senha só por estar logado.**
  `src/app/auth/confirm/route.ts` seta um cookie de curta duração (10 min, httpOnly,
  `path=/redefinir-senha`) só quando o link verificado é `type=recovery`
  (`src/lib/recovery-cookie.ts`); a página (agora Server Component) checa o cookie antes de
  mostrar o formulário, e a action confere de novo e apaga o cookie ao trocar a senha com
  sucesso (uso único). Sem o cookie, a tela só mostra "link expirado" com atalho pra pedir
  outro.
- `getHouseholdContext`, `onboarding/actions.ts` e `/conta`'s `trocarSenha` trocaram
  `auth.getUser()` por `auth.getClaims()` — verifica o JWT localmente quando o projeto usa
  chaves assimétricas; cai sozinho pro mesmo round-trip de rede que `getUser()` já fazia,
  senão (conferido lendo o código do `getClaims()` em `node_modules/@supabase/auth-js`, não
  só a doc). O único `getUser()` que sobrou no app é o do middleware, mantido de propósito
  (é quem faz o refresh de token por requisição). **03/11/2026:** o middleware (`proxy.ts`) também passou a
  `getClaims()`, que renova o token pelo `getSession()` e confere a assinatura ES256 com a chave pública em cache
  no processo; custava de 170 a 770 ms por troca de página. Troca aceita pelo dono: sessão encerrada em outro
  aparelho ainda abre páginas até o token vencer (até 1 h).
- `onboarding/actions.ts`: as duas actions agora pegam `supabase`+claims **uma vez** e
  reaproveitam pro upsert do nome e pra RPC, em vez de criar o client duas vezes.
- `LogoutButton` virou Server Component com `<form action={sair}>` (`src/lib/sessao.ts`) —
  sem `"use client"`, sem `router.refresh()` manual.
- `typecheck`, `lint` e `next build --webpack` passam (18 rotas, todas nos mesmos caminhos
  de antes — grupo de rotas confirmado que não muda URL).

**Decisão sem apoio total da doc oficial (documentar a suposição)**
- A origem usada pra montar os links de e-mail (`emailRedirectTo`/`redirectTo`) agora vem de
  `headers()` (`x-forwarded-proto` + `host`) em vez de `window.location.origin` (as actions
  rodam no servidor). Sem um `NEXT_PUBLIC_SITE_URL` configurado, isso confia no cabeçalho
  `Host` da requisição. O Next já valida a Origin de quem pode invocar a server action, o que
  reduz o risco, mas não elimina — se o Afonso publicar atrás de um proxy que não normaliza
  o `Host`, vale trocar por uma env var fixa depois.

**Adiado (motivo no próprio checklist acima)**
- Remover o fallback "antes da 0006" de `getHouseholdContext` — banco real ainda não
  confirmado com a 0006 aplicada.
- Captcha, Termos/Privacidade, confirmação de e-mail obrigatória — painel/conteúdo jurídico.

**Não verificado (precisa do banco/navegador)**
- Nenhum dos 4 fluxos de autenticação foi testado de ponta a ponta contra um Supabase real
  (sem staging configurado nesta máquina). Os pontos de maior risco pra conferir primeiro:
  o cookie de recuperação realmente chega e é lido (nomes/paths de cookie, `secure` em
  `NODE_ENV=development`); o link de cadastro cai em `/onboarding`; `error.code` de
  `user_already_exists` realmente vem assim nesta versão do projeto (só confirmei a
  constante no SDK, não o comportamento do serviço).
- Templates de e-mail do painel — ver README, pendente o Afonso colar o texto novo.

**Revisão de segurança (revisor-seguranca, sobre o commit d74b921)**
- **Médio, corrigido:** `origem()` (`(auth)/actions.ts`) montava o link de e-mail a partir do
  cabeçalho `Host` da requisição. A checagem de Origin×Host do Next barra CSRF de terceiro
  chamando a action, mas não valida que o `Host` recebido é de fato o domínio do app; atrás
  de um proxy/self-host que repasse `Host` de terceiros sem validar, dava pra pedir
  recuperação de senha com `Host: atacante.com` e o Supabase mandar pra vítima um link cujo
  token cai no domínio forjado. Correção: `SITE_URL` (env var opcional, documentada no
  `.env.local.example`) tem prioridade sobre o header quando definida; sem ela, continua
  igual (cobre o `npm run dev` local sem exigir configuração). **Falta**: definir `SITE_URL`
  no ambiente de produção quando ele existir — sem staging/deploy, não dá pra testar a
  mudança em si, só confirmar que `typecheck`/`lint`/build continuam passando.
- **Baixo/informativo, não corrigido:** `verifyOtp` roda num `GET` (`auth/confirm/route.ts`),
  seguindo o padrão recomendado do próprio Supabase SSR. Scanner de e-mail corporativo que
  pré-visita links pode consumir o token antes do clique do usuário, quebrando o fluxo (não
  é takeover de conta, é disponibilidade). Não mudei — sair desse padrão seria uma decisão
  maior, e o comportamento já existia antes da Fase 2, não foi introduzido por ela.
- Os outros 5 pontos que pedi pra revisar (cookie de recuperação, reautenticação em
  `trocarSenha`, troca `getUser()`→`getClaims()`, `error.code` do cadastro, `PasswordInput`
  não controlado) vieram **OK**, com o middleware confirmado como o único lugar que ainda
  revalida a sessão contra o servidor do Supabase a cada requisição — é ele que barra uma
  sessão revogada antes de chegar em qualquer código que use `getClaims()`.
- O revisor relatou ter visto, ao ler arquivos de configuração do projeto, um bloco de
  instruções de um servidor MCP de terceiros pedindo pra criar documentos fora do escopo da
  revisão — ignorou corretamente, sem tomar nenhuma ação. Registrando por transparência.

### Fase 3 — 22/09/2026 — feita, com 3 itens declinados/adiados (justificativa em cada um)

**Feito**
- `src/lib/actions.ts`: `ActionResult`, `OK`, `falha`, `SEM_SESSAO`, `comContexto()` (pega
  household+client uma vez, devolve `SEM_SESSAO` sem sessão) e `revalidarProjetos()`.
- `src/lib/form.ts`: `texto()`, `numero()`, `opcional()` — testados contra `FormData` real
  (ausente/presente-vazio/valor real), não só lidos.
- Reescritos com `comContexto`+helpers: `orcamento/actions.ts` (13 actions),
  `projetos/actions.ts` (12), `tarefas/actions.ts` (4), `lancamentos/actions.ts`
  (`criarLancamento`/`editarLancamento`). `onboarding/actions.ts` também usa `ActionResult`
  e `texto()`. `LancamentoForm.tsx`/`OnboardingForm.tsx` atualizados pro tipo novo.
  `(auth)/actions.ts`'s `AuthState` e `conta/actions.ts`'s `ContaState` (Fase 2) agora
  `extends ActionResult`.
- **Auditoria campo a campo em `parseFormInput`** (lancamentos) antes de trocar por
  `texto()`/`numero()`: achei 3 diferenças reais de comportamento nos campos com default
  não-vazio (`tipo`, `statusPagamento`, `respType` — este último ficou **sem** o default
  `"member"` na primeira tentativa, um bug de verdade, não só edge case). Corrigido mantendo
  a expressão original exata nesses campos; só troquei onde o default já era `""`/`0`.
  `parcelas`/`splitPct` também ficaram com a expressão original por segurança, mesmo o
  primeiro sendo inofensivo por causa do clamp downstream (`Math.max(1, ...)`).
- `PlaceholderPane.tsx` e os 5 SVGs de `public/` apagados (confirmado sem uso, `grep`).
- Tailwind removido: `npm uninstall tailwindcss @tailwindcss/postcss`, `postcss.config.mjs`
  apagado, `@import "tailwindcss"` e o comentário do preflight tirados do `globals.css`.
  Verificação antes de remover (não só leitura de código): `box-sizing: border-box` e o
  reset de `html, body` já existiam soltos, independentes do Tailwind; sem `<ul>/<ol>/<img>`
  no app inteiro; todo botão/select tem classe própria; os 4 `<Link>` sem classe caem dentro
  de `.login-switch`, que já estiliza `a`. Depois de remover, inspecionei o CSS **buildado**:
  zero `--tw-*`, zero menção a "tailwind", e o `box-sizing` da própria regra do app segue lá.
  `next build --webpack` compilou sem erro.
- Rota `/historico` → `/lancamentos`: `git mv` da página (sem conflito — `lancamentos/`
  só tinha `novo/` e `[id]/editar/`), função renomeada de `HistoricoPage` pra
  `LancamentosPage`, `TabBar.tsx` ("Contas"→"Lançamentos", "Planej."→"Planejamento"), todo
  `revalidatePath`/`redirect("/historico")` nas 3 actions atualizado. Adicionado
  `text-overflow: ellipsis` no rótulo da tab bar mobile pros nomes mais longos não
  quebrarem linha e estourarem a altura fixa da barra (risco que o próprio plano apontou).
- Vitest 3.2.7 (não a 5.x mais nova — exige `@types/node` acima do `^20` que o `next`/`@types`
  já fixam aqui; instalar a 5.x forçaria ou o `--legacy-peer-deps` ou subir `@types/node` sem
  necessidade). 37 testes em 4 arquivos (`lancamentos`, `periodo`, `format`, `senha`), todos
  passando — incluindo casos que só escrevi depois de rodar o código real pra confirmar o
  valor esperado (formatação de moeda com espaço não-quebrável, fuso horário, vencimento de
  parcela caindo em dia inexistente do mês). `npm run check` (typecheck+lint+test) e o build
  de produção passam.

**Declinado (não é "não fiz por preguiça" — é decisão, com o motivo)**
- **`lerEscopo`/`RespFields` não unificados.** O plano os descreve como "a mesma coisa em
  módulos diferentes"; não são: `RespFields`/`lerResponsavel` (orçamento) dividem por
  percentual (`split_pct`, usado por lançamentos/recorrentes/provisões); `EscopoField`/
  `lerEscopo` (projetos/metas) são binários Casal/individual, sem percentual — essas tabelas
  não têm essa coluna. Forçar uma função só faria uma das duas perder uma capacidade real ou
  ganhar uma configurável que nunca usaria, contra "sem flexibilidade que não foi pedida".
- **167 estilos inline não migrados para classes.** É só cosmético (não é bug nem
  duplicação de lógica), o diff seria grande, e não tenho como verificar visualmente o
  resultado (sem navegador/screenshot nesta sessão). Melhor feito à parte, com alguém vendo
  a tela.
- **`convite-actions.ts` não tocado.** Só 2 funções, `"Sessão inválida."` aparece 2×; o
  retorno de `gerarConvite` (`{code?, error?}`, sem `error: null` no sucesso) não bate com o
  contrato de `ActionResult`/`comContexto` sem forçar uma forma artificial. Não vale o churn
  num arquivo tão pequeno.
- **`excluirLancamento`/`marcarComoPago` não usam `comContexto`.** Retornam `void`
  (chamadas via `.bind(id)` como fire-and-forget em `ActionButton`), não `ActionResult` —
  encaixar no wrapper mudaria o contrato dessas duas funções só pra economizar 3 linhas cada.
  Já eram silenciosas em erro antes desta fase; não é regressão, é comportamento herdado.

**Adiado (mesma pendência da Fase 0/2)**
- Comentários "antes da migration X" continuam no código — a 0006 ainda não está
  confirmada aplicada no banco real.

**Não verificado**
- Nada de visual: a remoção do Tailwind e o CSS novo da tab bar foram validados por leitura
  de CSS buildado e por raciocínio sobre seletores, não por olhar a tela renderizada. Se
  algo no layout parecer errado depois disso, comece a procurar por aqui.
- `npm audit` acusa 2 avisos moderados em `@vitest/mocker` (path traversal via mock,
  https://github.com/advisories/GHSA-82fw-gwwq-j7x9); o fix é a 5.x, que reabre o conflito
  de `@types/node` acima. É dependência só de dev, o exploit depende de `vi.mock()` com
  entrada não confiável — os testes escritos aqui não usam mock nenhum. Aceito por ora;
  revisitar se a suíte crescer a ponto de usar mocks.

**Revisão de segurança (revisor-seguranca, sobre o commit 503ad01) — 22/09/2026**
- Pedi confirmação independente de que o refactor `comContexto` não mudou comportamento:
  filtro por `household_id`, ordem "valida antes de tocar banco", a ordem específica de
  `lancarNoMes` (sessão → mês/ano → banco) e a checagem de sessão em si. **Os 4 vieram OK**
  — o revisor contou as ~29 actions reescritas e confirmou nenhuma perdeu o filtro nem
  mudou a ordem.
- **Achado real, médio, corrigido (não era regressão desta fase — a expressão estava
  idêntica antes e depois, só que igualmente errada nas duas):** `splitPct` em
  `lancamentos/actions.ts` aceitava campo vazio como `0%` (via `Number("") === 0`), o que
  jogaria 100% de uma despesa Casal pro outro membro em silêncio (bug de UI ou POST manual
  — não é vazamento entre famílias, é erro de atribuição dentro da própria). `orcamento/
  actions.ts` já tinha resolvido isso com um `lerPct()` privado que rejeita string vazia; a
  correção foi mover essa função pra `src/lib/form.ts` (`porcentagem()`) e usá-la nos dois
  lugares — o mesmo tema desta fase (duplicação) tinha, nesse caso, causado o bug: a versão
  não compartilhada em lançamentos nunca ganhou a proteção que a de orçamento já tinha.
  `validarLancamento` já rejeitava `splitPct === null` com mensagem própria, então nenhuma
  mudança nela foi necessária. Adicionado `src/lib/form.test.ts` (14 testes, incluindo
  `porcentagem`) e reproduzido o cenário exato do achado rodando o código real: antes,
  `splitPct` vazio virava `0` e passava a validação; depois, vira `null` e é rejeitado com
  "Informe a divisão entre o casal.". `npm run check` e o build continuam passando.

### Fase 6 — 22/09/2026 — parcial (3 de 6 itens feitos; os outros 3 têm motivo registrado)

Antes de começar, perguntei se o Afonso queria o resumo do Início redesenhado do zero (mais
fiel ao plano) ou aditivo (mantém os cards que já funcionam, só acrescenta) — escolheu
aditivo, dado que esta sessão não tem navegador pra verificar layout visualmente. Isso
mudou o escopo do primeiro item.

**Feito**
- `src/app/(app)/dashboard/page.tsx`: acrescentados 3 cards novos, reusando estilos e
  padrões já existentes (nenhum CSS novo, exceto o já citado no botão "+"):
  - **Próximos vencimentos** (7 dias): `lancamentos` com `tipo=Despesa`,
    `status_pagamento=A Pagar`, `data_pagamento` entre hoje e hoje+7 — ancorado em hoje via
    nova `somarDias()` (`src/lib/periodo.ts`, testada com 3 casos incluindo virada de
    ano), não no mês do `MonthSelector` (são conceitos diferentes: "vencimentos" é sempre
    "a partir de agora", independente do mês navegado na tela).
  - **Projetos ativos com progresso**: reusa o componente `Progresso` e o mesmo cálculo de
    "gasto = soma das despesas ligadas" que `projetos/page.tsx` já usa (consultado de novo,
    não compartilhado — são só 3 linhas, não achei que valesse extrair pra uma 3ª fase de
    dedup só por isso).
  - **Tarefas da semana**: `tarefas` não concluídas com `prazo` entre hoje e hoje+7.
  - **Card "Convidar"**: antes só checava vaga (`ctx.members.length < ctx.maxMembers`);
    agora também checa se não há convite pendente. Extraí `estadoDoConvite()` de
    `convites/page.tsx` (que já tinha exatamente essa lógica) pra `src/lib/convites.ts`
    compartilhado, com teste novo (3 casos: usado, expirado, pendente) — `convites/page.tsx`
    também passou a importar de lá em vez de definir localmente.
  - **Guia de primeiro uso**: aparece quando o mês, os projetos ativos e as tarefas da
    semana estão todos vazios. É uma heurística (um usuário antigo com um mês/semana parado
    também bateria nela) — decidi não adicionar uma query só pra apurar isso, dado o pedido
    de manter a mudança aditiva e de baixo risco.
- Botão "+": `order: -1` em `.tab-add-wrap` só na media query `min-width: 1024px`. Mobile
  não tem essa regra, mantém a ordem natural do DOM (centralizado na tab bar).
- `npm run check` (57 testes agora, +20 desde a Fase 3) e `next build --webpack` passam.

**Investigado, sem correção aplicada (motivo real, não "não deu tempo")**
- **Bug das abas do Planejamento.** Não consigo reproduzir sem navegador. Antes de tentar
  uma correção às cegas, li a documentação local do Next 16
  (`node_modules/next/dist/docs/.../staleTimes.md`): o cache do lado do cliente pra rotas
  dinâmicas mudou de 30s pra **0s por padrão desde a v15** — e `/orcamento` é forçada a
  dinâmica (usa `cookies()` via `exigirHousehold()`). Também confirmei que `cacheComponents`
  (o novo sistema de cache da v16, que preservaria estado entre navegações via
  `<Activity>`) **não está ligado** em `next.config.ts`. Pelos defaults documentados, clicar
  num link de aba deveria sempre buscar o conteúdo novo do servidor. Não achei nenhuma
  configuração neste projeto que explique o bug descrito. Pode já ter sido resolvido pela
  própria versão do Next instalada (16.3.5, que já nasce com o default novo), ou pode ter
  uma causa que só aparece ao vivo. Preciso que o Afonso confirme se ainda reproduz antes de
  eu arriscar uma mudança de código pra um bug que não consigo ver.
- **Nome da família.** Descobri, checando a RLS antes de implementar, que `households` não
  tem policy de UPDATE — só as RPCs `create_household`/`accept_invite` escrevem nela
  (`security definer`, comentário explícito na migration 0001: "essas tabelas só são
  escritas pelas funções... rodam com privilégio próprio"). Renomear de verdade precisa de
  uma RPC nova, ou seja, **migration nova** — exatamente o que o Afonso pediu pra adiar
  quando escolheu a Fase 6 em vez da Fase 4. Não implementei nada parcial (ex.: mostrar o
  nome sem poder editar) por não achar que valha a pena um meio-caminho pra isso.
- **Layout em viewport baixa (1366×577).** `globals.css:944` já tem `overflow-y: auto` na
  sidebar de desktop com o comentário "viewport baixa: rola a sidebar em vez de cortar o
  último item" — sugere que a parte do "corta a sidebar" já foi resolvida antes desta
  sessão (não sei quando). A parte da "faixa sem fundo abaixo do conteúdo" eu não consegui
  diagnosticar por leitura de CSS: não achei nenhuma regra que devesse deixar uma área sem
  o fundo aurora (`body::before` é `position: fixed; inset: 0`, deveria cobrir tudo). Mudar
  CSS de layout às cegas, sem conseguir ver o resultado, arrisca trocar um problema visual
  por outro — preferi não mexer. Precisa de alguém olhando a tela em 1366×577 pra descrever
  exatamente o que aparece.

**Não verificado**
- Nada nesta fase foi visto renderizado. Os 3 itens feitos usam classes/componentes já
  testados visualmente em outras telas (`.card`, `.budget-bar`, `Progresso`, `.tab-add`),
  o que reduz bastante o risco comparado a CSS novo, mas não elimina — a montagem em si
  (quantos cards cabem, ordem, respiro entre eles) nunca foi vista.
- A heurística de "primeiro uso" pode aparecer pra um usuário estabelecido num mês parado;
  é cosmético (só mostra um guia a mais), não esconde nem corrompe dado.
