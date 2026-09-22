# Plano de profissionalização — app Fundo! (web)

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
- [ ] `interface ActionResult` definida em 4 lugares (`orcamento/actions.ts`, `projetos/actions.ts`, `tarefas/actions.ts`, + `LancamentoActionState`/`OnboardingState` no mesmo formato) → um tipo só em `src/lib/actions.ts`.
- [ ] `revalidarProjetos()` duplicada em `lancamentos/actions.ts` e `projetos/actions.ts` → mover para `src/lib/actions.ts`.
- [ ] ~40 leituras manuais `String(formData.get("x") ?? "").trim()` → helpers `texto()`, `numero()`, `data()` (já existem locais em `projetos/actions.ts`; promover para `src/lib/form.ts`).
- [ ] "Sessão inválida." repetido 7× → wrapper `comContexto(async (ctx, supabase) => ...)` que obtém `getHouseholdContext()` + client e devolve `SEM_SESSAO` se não houver.
- [ ] `lerEscopo` (eu/casal) e `RespFields` fazem a mesma coisa em módulos diferentes → uma função de escopo compartilhada.

**Morto / desnecessário:**
- [ ] `src/components/PlaceholderPane.tsx` — nenhum uso. Apagar.
- [ ] `public/file.svg`, `globe.svg`, `next.svg`, `vercel.svg`, `window.svg` — template do Next, sem uso. Apagar.
- [ ] **Tailwind** (`tailwindcss`, `@tailwindcss/postcss`, `@import "tailwindcss"`) — nenhuma classe utilitária usada. Decidir: ou remover (atenção: o `@import` traz o reset "preflight"; incluir um reset mínimo no `globals.css`), ou adotar de verdade. Recomendação: remover.
- [ ] Após Fase 0, remover todo comentário/código de compatibilidade "antes da migration X".
- [ ] Raiz do repositório: há ~50 pastas de ferramentas de IA (`.adal`, `.bob`, `.kiro`, `.trae`, `.roo`...) criadas por instalação de skills. Adicionar ao `.gitignore` da raiz ou remover (perguntar ao Afonso).

**Estilo:**
- [ ] 167 `style={{...}}` inline nos componentes. Migrar para classes no `globals.css` (ou CSS Modules por componente). Prioridade: `projetos`, `orcamento`, `tarefas`.
- [ ] Padronizar nomes: menu "Contas" aponta para `/historico` → renomear rota ou rótulo (sugestão: rota `/lancamentos`, rótulo "Lançamentos"). "Planej." → "Planejamento" (no mobile pode abreviar via CSS).

**Qualidade mínima:**
- [ ] Adicionar testes (Vitest) para `src/lib/*` puros: `lancamentos.ts` (parcelas, validação), `periodo.ts`, `format.ts`, `senha.ts`.
- [ ] Script `npm run check` = typecheck + lint + test.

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

- [ ] **Início** hoje: 3 cards gigantes com R$ 0,00 empilhados + card de convite permanente. Refazer com: resumo do mês compacto (receitas/despesas/saldo em uma linha), **próximos vencimentos** (7 dias), **projetos ativos com barra de progresso**, tarefas da semana, e o card "Convidar" só enquanto a família tiver vaga e nenhum convite pendente.
- [ ] Estado vazio útil (primeiro uso): guia "1. cadastre suas contas fixas, 2. crie um projeto, 3. convide seu parceiro(a)".
- [ ] Botão "+" hoje fica no meio da lista da sidebar → no desktop, botão fixo no topo da sidebar; no mobile, manter central na tab bar.
- [ ] Abas do Planejamento: ao clicar em "Orçamento" a tela permaneceu em "Fixos" (via URL `?aba=` funciona). Investigar e corrigir (link com `scroll={false}`/`searchParams` não re-renderizando?).
- [ ] Nome da família "Afonso e Mariana" com 1 membro: sugerir renomear no onboarding ou em `/conta`.
- [ ] Revisar layout em viewport baixa (notebook 1366×577 corta a sidebar; faixa sem fundo abaixo do conteúdo).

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
  (é quem faz o refresh de token por requisição).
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
