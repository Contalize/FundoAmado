# Segurança do FundoAmado — mapa e estado

Auditoria de 27/10/2026. Este arquivo é o ponto único para saber **o que está protegido, onde, e o que ainda
falta**. Atualize-o quando uma migração, uma action, uma chave ou uma permissão mudar. Cada item diz se está
*em vigor*, *preparado* (arquivo pronto, não aplicado ao banco real) ou *pendente* (depende do dono).

## 1. O que protegemos

- Dados financeiros de cada família: lançamentos, contas e saldos, orçamento, projetos, comprovantes (PDF e
  imagem), convites e o registro de auditoria.
- Acesso: e-mail e senha, sessão (cookies), chaves do Supabase, o segredo do cookie de recuperação.
- A conta do dono nas ferramentas que operam o banco (painel, MCP, Vercel, GitHub).

## 2. Fronteiras de confiança

```
Navegador ──► Vercel / Next (proxy.ts, server actions, route handlers)
    │                │
    │                ▼
    └────────► Supabase: Auth · PostgREST · Storage ──► Postgres (RLS)

Agente de IA / MCP ─────────────────────────────────► Supabase (com as credenciais do dono)
```

- O navegador também fala **direto** com o Supabase (login, consultas do cliente, envio de comprovante) usando a
  chave *publishable*, que é pública por desenho. Por isso **a proteção que vale é a do banco** (RLS, grants,
  restrições). O que o Next valida melhora a mensagem de erro; o que o banco valida é o que impede o abuso.
- `service_role` / secret key **nunca** entra no código nem na Vercel. O app não a usa.
- O agente de IA é uma terceira entrada. Ele lê texto de terceiros (memo de extrato importado, descrição digitada
  por qualquer membro, logs de API) e tem as credenciais do dono: ver §7.

## 3. Controles por camada

### Banco (Postgres / Supabase)

| Controle | Onde | Estado |
|---|---|---|
| RLS ligada em toda tabela; policy `using`/`with check` por `is_household_member` e `can_see_resp` (privacidade "Só eu") | 0001–0005, 0008, 0011, 0012 | em vigor |
| Convite de 12 caracteres, uso único, revogável | 0006 | em vigor |
| Comprovantes: bucket privado, nome no formato exato, só jpg/png/webp/pdf | 0007, 0009 | em vigor |
| Auditoria só de inserção (quem criou, alterou, excluiu), 14 tabelas | 0010 | em vigor |
| Permissão por coluna onde só parte da linha muda (ex.: item da lista de compras) | 0013, 0014 | em vigor |
| Chave de importação única por família e por quem importou | 0015 | em vigor |
| **Acesso mínimo:** `anon` sem nada em `public`; `PUBLIC` e `anon` sem EXECUTE nas funções; `authenticated` sem TRUNCATE/REFERENCES/TRIGGER/MAINTAIN; sem escrita direta em `households`, `household_members`, `household_invites`; privilégios padrão futuros fechados; um usuário em uma família só (`unique (user_id)`); limite de nome; funções NOVAS também nascem sem `PUBLIC`/`anon`. Termina com um **autoteste** que desfaz a transação se alguma função do app perder o EXECUTE de `authenticated` ou se sobrar uma executável por `anon` | **0016** | **preparado** |
| **Integridade entre famílias:** categoria e forma de pagamento de um registro têm de ser da mesma família (chaves compostas `(id, household_id)` que **substituem** as simples: duas chaves para a mesma tabela deixam o PostgREST em dúvida em `.select("*, formas_pagamento(nome)")`, que o app usa nos fixos); `created_by` exigido no INSERT e congelado no UPDATE em 6 tabelas | **0017** | **preparado** |
| **Limites de texto e de datas** (descrição ≤ 200, obs ≤ 2000, datas 2000–2100, parcelas 1–48) | **0018** | **preparado** |
| **Conta no fixo:** `recorrentes.conta_id` com FK composta para `contas` e gatilho `recorrentes_guard_conta` (fixo da família só em conta da família; fixo pessoal só em conta pessoal de quem paga), porque o fixo do casal é lançado por quem abrir o app e a conta pessoal só aceita lançamento do casal do dono | **0035** | **preparado** (provada em PGlite, 07/12) |
| **Projeto no lançamento:** a action confere antes de gravar que o projeto existe para quem lança (RLS esconde o privado do outro) e tem o mesmo escopo ("Só meu" × "De todos"), além do gatilho `guard_projeto_escopo` (0004); a sugestão por período ("Faz parte de…?") nunca liga sozinha. `projetos.data_inicio` com `check` de período e faixa | **0036** | **preparado** (provada em PGlite, 07/12) |
| **Fechamento de compra:** `fechar_compra` e `desfazer_compra` são INVOKER (RLS e gatilhos de quem chama), sem `anon`; família, autor e tipo não vêm do pedido; carrinho que mudou não grava nada; `lancamentos_cupom_uk` barra o mesmo cupom NFC-e pelas duas pessoas; item ↔ gasto com FK composta | **0037** | **em vigor** no banco real desde 10/12 (PGlite 23 checagens, revisor-seguranca) |
| **Listas e rateio:** `lista_participantes` e `lancamento_rateios` seguem a visibilidade da lista (lista "só minha" não vaza para o par); o rateio só se escreve por `dividir_compra` (SECURITY DEFINER, sem `anon`, confere família, lista, lançamento e somas) | **0039**, **0040**, **0041** | só no banco de teste (12/12; PGlite 34 checagens) |

### Aplicação (Next.js)

| Controle | Onde | Estado |
|---|---|---|
| Toda server action começa em `getHouseholdContext()` e filtra por `household_id`; `created_by` vem do contexto | `src/app/(app)/**/actions.ts` | em vigor |
| Só mensagens de erro deliberadas (P0001) chegam ao usuário; o resto vira texto genérico | `src/lib/erros.ts` (`msgErro`) | em vigor |
| IDs de URL e de formulário validados como UUID antes de consultar | `ehUuid` (`src/lib/form.ts`), usado em `convite-actions`, `lancamentos/actions`, `projetos/[id]/page` | em vigor |
| Mês e ano da URL validados (1–12; 2000–2100) | `mesDaUrl`, `anoDaUrl` em `src/lib/periodo.ts` | em vigor |
| Categoria de fixo/provisão/orçamento conferida contra a família antes de gravar | `orcamento/actions.ts` | em vigor |
| Modal do "+": grava pelo caminho do formulário completo (`gravarNovoLancamento`); a forma é lida do banco e decide o que vale (conta obrigatória fora do crédito, cartão no crédito, parcelas só no crédito, agendar só boleto, repetir só débito automático); data, status e vencimento saem do servidor, nunca do pedido; receita e família de uma pessoa sempre privadas | `lancamentos/actions.ts` (`criarLancamentoRapido`), `src/lib/lancamento-rapido.ts` | em vigor |
| Recuperação de senha: cookie **assinado** (HMAC-SHA256), preso ao usuário, expira em 10 min, só no caminho `/redefinir-senha`. Antes era o texto `1`, forjável | `src/lib/recovery-cookie.ts`, `auth/confirm/route.ts`, `(auth)/actions.ts` | em vigor |
| Trocar a senha logado encerra as outras sessões (`signOut({ scope: "others" })`); redefinir pelo link encerra todas, inclusive a atual, e manda ao login (`scope: "global"`, §5c) | `conta/actions.ts`, `(auth)/actions.ts` | em vigor |
| Onboarding recusa criar segunda família para quem já tem uma | `onboarding/actions.ts` | em vigor |
| Cookies de sessão com `Secure` em produção | `src/lib/supabase/{server,middleware,client}.ts` | em vigor |
| Cabeçalhos: CSP (sem iframe, `<object>`, `<base>`; só o próprio app e o Supabase como destino), HSTS, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; sem `X-Powered-By` | `next.config.ts` | em vigor (conferido em `next start` local, 27/10) |

Limites da CSP: `script-src 'unsafe-inline'` (o Next injeta scripts na hidratação); a fase 2 troca por *nonce* em
`src/proxy.ts`. **Conferida no navegador só nas telas sem login** (`/login`, `/cadastro`, `/esqueci-senha`: Chrome
sem janela, zero violações no console, com teste de controle que prova que o detector enxerga uma violação). As
telas logadas (comprovante do Supabase Storage, prévia `blob:`, gráficos) **não foram testadas em navegador**. Por
isso, no primeiro deploy, subir com `CSP_MODO=report` (a política só relata, não bloqueia), navegar pelo app com a
conta real olhando o Console, e só então tirar a variável para a CSP passar a bloquear.

### Dependências e segredos

- `next` 16.4.3 (era 16.3.5, com 7 avisos de segurança, entre eles DoS em Server Actions e RCE na otimização de
  imagem com SVG). `npm audit --omit=dev` em `web/`: **0 vulnerabilidades**. Restam avisos só na cadeia de
  desenvolvimento do `vitest` (`tinypool`, `@vitest/mocker`): não vai para produção; sair exige `vitest` 5 (major).
  Na raiz, `npm audit`: 0.
- **Histórico do git sem segredo**: 47 commits varridos (padrões de chave do Supabase, JWT, `postgres://`, PEM,
  tokens de GitHub, AWS, Google, Slack). `web/.env.local` nunca foi versionado. O repositório é privado.
- `web/.env.local.example` não tem mais `SUPABASE_SECRET_KEY`; tem `RECOVERY_COOKIE_SECRET` (**obrigatório em
  produção**, 32+ caracteres; sem ele a recuperação de senha lança erro em vez de cair num valor padrão).

## 4. Conferido ao vivo no banco real (27/10/2026, só leitura)

- As 10 funções que o app chama (`accept_invite`, `create_household`, `create_invite`, `revoke_invite`,
  `is_household_member`, `can_see_resp`, `contas_com_saldo`, `ajustar_saldo_conta`, `aprovar_fornecedor`,
  `pode_usar_comprovante`) têm grant **explícito** a `authenticated` e nenhum a `PUBLIC`: tirar `PUBLIC` e `anon`
  (0016) não as afeta.
- 6 funções de gatilho (`guard_projeto_escopo`, `lancamentos_guard_conta`, `lancamentos_guard_resp`,
  `projetos_guard_escopo`, `set_updated_at`, `tarefas_guard`) hoje têm EXECUTE para `PUBLIC` e `anon`. A 0016 as
  fecha; gatilho não precisa de EXECUTE de quem o dispara.
- Nenhuma extensão instalada no schema `public` (`pgcrypto` e `uuid-ossp` em `extensions`, `vault` em `vault`):
  o `revoke ... on all functions in schema public` não atinge função de extensão.
- Nenhuma policy permissiva antiga sobrando nem policy extra colada à mão (31 policies em `public` e 3 em
  `storage.objects`, todas com os nomes que as migrações dão). Postgres 17.6. Nenhuma função em `public` com dono diferente de `postgres`
  e **nenhum gatilho em `auth.users`** (o perfil nasce pelo app).
- **Nenhum dado existente viola** os limites da 0016 e da 0018 (nomes, textos, datas, parcelas; a maior descrição tem
  58 caracteres) nem as chaves da 0017 (0 registros ligados a categoria de outra família). As migrações não abortam
  por dado.
- `pg_default_acl`: hoje, em `public`, funções novas do `postgres` nascem com EXECUTE explícito para `anon`,
  `authenticated` e `service_role`, e não há padrão global, então o `PUBLIC` vem do padrão embutido do Postgres. É
  por isso que a 0016 precisa do revoke **global** do papel `postgres`, além do `in schema public`.

### Testado num Postgres descartável (27/10/2026)

As migrações 0016–0018 foram executadas depois de 0001–0015 num Postgres 16 local com o Supabase imitado (papéis
`anon`/`authenticated`/`service_role`, `auth.uid()` lendo o JWT, `storage`, privilégios padrão iguais aos do banco
real): **48 verificações passaram.** Entre elas, antes/depois do mesmo cenário: categoria de outra família e
`created_by` forjado entravam e agora dão `23503` e recusa do gatilho; `anon` perde tabelas, sequências e funções;
`INSERT` direto em `households` dá `42501`; segunda família para o mesmo usuário dá `23505`; descrição de 201
caracteres e ano 2101 dão `23514`; apagar um fixo solta só `recorrente_id`; função criada depois da 0016 não é
executável por `anon` nem por `PUBLIC`; e o autoteste da 0016 aborta nos dois sentidos. Um **teste de mutação**
(removendo a linha global dos privilégios padrão) faz exatamente esses testes falharem, então eles não são vazios.
As consultas do §8 foram rodadas lá e funcionam. Diferença conhecida: o PG16 não conhece o privilégio `MAINTAIN`
(o real é 17.6), que foi retirado só da cópia de teste. Isto **não substitui** conferir o banco real depois de
aplicar.
- Chaves estrangeiras de `created_by` são `NO ACTION`: **excluir um usuário hoje falha**. Resolver é a 0019
  (ciclo de vida: sair da família, remover membro, "excluir minha conta"), que depende das decisões do §6.

## 5. Achados desta auditoria e destino

| Gravidade | Achado | Destino |
|---|---|---|
| Alta | Cookie de recuperação era o texto `1`: qualquer um que o criasse à mão chegava à troca de senha de uma sessão válida | corrigido (cookie assinado e preso ao usuário) |
| Alta | `anon` e `PUBLIC` com privilégios que o Supabase concede por padrão (tabelas, sequências e EXECUTE de funções; `TRUNCATE` ignora RLS) | 0016 preparada |
| Alta | `next` 16.3.5 com avisos de segurança | corrigido (16.4.3) |
| Média | Categoria/forma de pagamento de outra família podia ser ligada a um registro (e travar a exclusão dela) | 0017 preparada; o app já conferia, agora o banco também |
| Média | `created_by` não exigido no INSERT: gravar "em nome de" outro membro | 0017 preparada |
| Média | Mesmo usuário em mais de uma família (ambiguidade em `getHouseholdContext`) | 0016 preparada (`unique (user_id)`); app recusa na criação |
| Média | `salvarOrcamento` e provisões aceitavam categoria de outra família | corrigido |
| Baixa | Textos sem limite no banco (só o HTML limitava) | 0018 preparada; app com os mesmos limites |
| Baixa | `mes`/`ano` da URL sem validação; `marcarComoPago` sem UUID nem filtro de status; `projetos/[id]` sem UUID | corrigido |
| Baixa | Cookies sem `Secure`; sem cabeçalhos de segurança | corrigido |
| Média | (revisor) O `revoke ... from public` dos privilégios padrão só valia para o `anon`: função nova continuaria executável por `PUBLIC` | corrigido na 0016 (revoke global do papel `postgres`); confirmado por teste e por mutação |
| Média | (revisor) A 0016 não verificava no fim se o app continuava com EXECUTE | autoteste na 0016 desfaz a transação |
| Média | (revisor) O cookie de recuperação guarda a tela e a action, não o Supabase: quem já tem o token de sessão chama `updateUser` direto | limite documentado no código e aqui; ligar *Secure password change* no painel (§6) |
| Baixa | (revisor) Sem `RECOVERY_COOKIE_SECRET` o link de recuperação era gasto antes de o erro aparecer | corrigido: o segredo é checado em `/auth/confirm` antes da troca do `code`; o fluxo `token_hash` não usa o segredo (08/12, §5c) |
| Baixa | (revisor) Fixos e datas: o banco passa a barrar (0018) mas o app só dava "Não foi possível criar" | corrigido: mensagem clara em `criarRecorrente`, `editarRecorrente` e `validarLancamento` |
| Baixa | (revisor) Gatilho de autoria barrava até a correção administrativa no SQL Editor | corrigido na 0017 (só interfere com usuário logado); testado |
| Baixa | (revisor) Sem `SITE_URL`, o link dos e-mails usava o cabeçalho Host, também em produção | corrigido: em produção a falta dela é erro de configuração |
| Baixa | (revisor) `script-src 'unsafe-inline'`; `accept_invite` sem limite de tentativas (48 bits de código, inviável de adivinhar); cadastro revela e-mail já usado se a confirmação de e-mail estiver desligada | aceitos por ora (CSP fase 2 com *nonce*); o último depende do painel (§6) |
| Info | Segredo no histórico do git | nenhum |

## 5b. Segunda passada (03/11/2026)

Escopo: as páginas e actions que a primeira revisão não leu, os fluxos entre funcionalidades e o **app legado em
Apps Script**. Resultado no `web/`: **nenhum IDOR** (toda consulta e escrita leva `household_id`; nenhum `.or()`,
`innerHTML`, `dangerouslySetInnerHTML` ou `eval` com dado do usuário; rotas GET só `exportar` e `auth/confirm`).

| Gravidade | Achado | Destino |
|---|---|---|
| Média | Cota esgotável por quem cria conta: sem teto por família, `auditoria` só cresce e o Storage aceita arquivos sem limite de quantidade | fechar o cadastro antes de divulgar a URL (§6.2); depois, limite por família e alerta de tamanho no Supabase |
| Baixa | O matcher do proxy deixava passar qualquer caminho terminado em `.png`/`.svg`…, inclusive `/projetos/x.png` (rota `[id]`), sem a checagem de sessão do proxy | corrigido: só arquivo de um segmento, na raiz ou em `/marca/` (`src/proxy.test.ts`; conferido com `next start`: logo e manifesto 200, caminho disfarçado 307) |
| Baixa | `excluirLancamento(soAPagar)` apaga o arquivo do Storage antes do `delete` condicional: se o parceiro marcar como pago nesse intervalo, o arquivo some e o lançamento fica | aceito (janela de milissegundos, só no Desfazer de fixo recém-lançado) |
| Baixa | Convite vale 7 dias e não é preso a e-mail; quem vir o código entra (adivinhar é inviável: 48 bits) | decisão do dono: encurtar a validade para 24–48 h? |
| Baixa | Dois aparelhos abertos: um pode recriar o fixo que o outro acabou de desfazer | aceito (volta como "Fixo novo", dá para desfazer; não perde dinheiro) |

**Terceira passada (03/11/2026, `revisor-seguranca` sobre o web/ até `2a67a94`):** nada crítico, alto ou médio; as
actions não dependem de 0016–0018 para funcionar (compatíveis antes e depois).

| Gravidade | Achado | Destino |
|---|---|---|
| Baixa | `marcarVariosComoPagos` cortava em 500 sem avisar, quebrava com argumento que não é lista e mandava até 500 uuids (~18 KB) na URL | corrigido: recusa explícita acima de 500, lotes de 100, `Array.isArray` (`pagamento-actions.test.ts`) |
| Baixa | `getHouseholdContext` ignorava erro do banco e tratava como "sem família" (mandaria quem está logado ao onboarding e, com `members` vazio, gravaria casal com `split_pct` 100) | corrigido: lança e cai no `error.tsx` (`household.test.ts`) |
| Baixa | Actions de projetos, etapas, cotações, metas e tarefas não validam UUID nem tamanho de texto no servidor (o banco barra com 22P02 e os `check` da 0004; a resposta é a mensagem genérica) | pendente, sem risco entre famílias: padronizar `ehUuid` e limites como em `compras/actions.ts` |
| Baixa | `exigir_autor` (0017) não cobre `listas_compras`, `itens_compra` e `recorrentes_pulados`; nenhuma regra lê `created_by` delas | pendente: incluir na lista do gatilho em migração futura (a 0017 já foi revisada e testada) |

**Quarta passada (03/11/2026, `revisor-seguranca` sobre `getClaims` no proxy e o aceite LGPD, `c5b6b93` e `5bfef6b`):**
nada crítico ou alto.

| Gravidade | Achado | Destino |
|---|---|---|
| Média | O aceite dos termos fica em `user_metadata`, que o próprio usuário reescreve pela API de login (`PUT /auth/v1/user`): dá para pular a tela, apagar ou antedatar o "aceite" (só da própria conta) | corrigido no código + **0019 não aplicada**: a prova vai para `termos_aceites` (sem escrita direta; `registrar_aceite` grava a hora do banco, uma vez por versão), chamada em `/aceitar-termos` e no onboarding; os metadados viram só atalho do proxy. Testado no Postgres local (11 casos). Quem pular a tela pela API fica sem linha na tabela, o que se vê |
| Baixa | Redirect do proxy logo depois de o `getClaims()` renovar o token saía sem os `Set-Cookie` novos (refresh token já trocado; fora da janela de reuso, a sessão cai) | corrigido: todo redirect copia os cookies (`middleware.test.ts`) |
| Baixa | A Política dizia que o app "nunca vê" a senha; ela passa pelo servidor a caminho do login | corrigido o texto |
| Info | Sessão revogada: com `getClaims` no proxy, páginas **e server actions** seguem aceitando o token até ele vencer (até 1 h; padrão do painel); chave revogada no painel fica até 10 min no cache do JWKS | aceito pelo dono em 03/11 |

### App legado (Google Apps Script) — **não alterado**

Continua exposto (`appsscript.json`: web app `ANYONE`, `executeAs: USER_DEPLOYING`, escopo `drive` completo). O
visitante sem a senha não lê nem grava dados da planilha (toda função de dados exige token), mas:

| Gravidade | Achado | Correção |
|---|---|---|
| Alta | `login` sem limite de tentativas (`Código.gs:187-197`; SHA-256 de uma rodada, comparação comum): qualquer conta Google pode testar senhas em laço; a senha é a única barreira da planilha e do Drive | contador de falhas no `CacheService` (5 falhas, bloqueio de 15 min) e senha aleatória de 14+ caracteres, exclusiva; **ou desligar o legado** |
| Média | `sendMonthlyReport` e `sendWeeklySummary` (`Código.gs:684`, `:840`) são públicos, sem `requireAuthorized_` e rodam como o dono: qualquer visitante dispara e-mails em laço e esgota a cota do `MailApp` | renomear com `_` no fim e recriar os gatilhos |
| Média | `Index.html:16-17` carrega chart.js e `lucide@latest` de CDN sem `integrity`, na página que recebe a senha e guarda o token | fixar versão e `integrity`, ou embutir |
| Baixa | XSS armazenado: dado da planilha em `innerHTML`/`onclick` sem escape (`Scripts.html`); sessão de 30 dias sem revogação; upload de cotação sem validar MIME/tamanho; escopo `drive` amplo demais | `esc()`/`escAttr()`; validar upload; escopo `drive.file` |

**Recomendação: desligar o legado.** Os dados foram importados em 08/10 e não há sincronização: qualquer lançamento
novo lá diverge e vira cópia exposta do mesmo histórico. Passos: Implantar → Gerenciar implantações → arquivar a do
web app; remover os gatilhos; apagar `USER_CREDENTIALS` e `SESSION_SECRET` das Script Properties; revogar o acesso do
app ao Drive em myaccount.google.com/permissions; deixar a planilha privada, como arquivo morto. Se ainda for usado
por um tempo, aplicar os três primeiros itens da tabela. Não verificável daqui: o modo de acesso real da implantação,
se `USER_CREDENTIALS` foi preenchido e com que senha, os gatilhos instalados e com quem a planilha/pasta é
compartilhada. Alterar o legado exige `clasp push` e nova implantação (pedem confirmação).

## 5c. Links de e-mail: envenenamento do link de senha e desvio de redirecionamento (08/12/2026)

Conselho de 5 agentes, só leitura; correção no código com teste. O painel do Supabase não é legível pelo MCP: os itens
"painel" são do dono (Authentication → URL Configuration, Email Templates, Email e Security notifications).

| Controle | Estado | Onde |
|---|---|---|
| Domínio do link vem da configuração, nunca do pedido | ok no código: em produção só `SITE_URL` validada (https, sem caminho, não localhost); o cabeçalho Host só no `npm run dev` | `src/app/(auth)/actions.ts` `origem()`, `src/lib/links-de-auth.ts` |
| Ataque pelo `redirect_to` direto na API do Auth | **painel**: Redirect URLs só `https://fundoamado.vercel.app/**` (sem `*.vercel.app` nem `**`) e templates de Reset/Confirm com `{{ .SiteURL }}/auth/confirm?token_hash=…`, que ignoram o `redirect_to` | `docs/ROTEIRO_ABERTURA.md` passo 3 |
| `next` do `/auth/confirm` não sai do site | ok: só caminho, sempre depois do `origin`; `//evil.com`, `/\evil.com`, `https://evil.com` testados | `src/app/auth/confirm/route.test.ts` |
| Login CSRF (Média): o link de confirmação ou de recuperação (`token_hash`) de uma conta, aberto por outra pessoa, a deixava logada na conta de quem mandou | corrigido: a confirmação encerra a sessão local e manda a `/login?confirmado=1`; a redefinição de senha encerra todas as sessões (`global`) e manda a `/login?senha-trocada=1`; se o Supabase recusar a senha nova, encerra a sessão deste navegador (`local`), apaga o cookie de recuperação e manda pedir outro link. Os avisos do login são textos fixos | `src/app/auth/confirm/route.ts`, `src/app/(auth)/actions.ts` `redefinirSenha` |
| Token aleatório, de uso único, com prazo | Supabase Auth; o de recuperação só é gasto no envio da senha; Email OTP Expiration ≤ 3600 s (**painel**; o advisor do banco real não acusa prazo longo em 08/12) | `actions.ts` `redefinirSenha` |
| E-mail ao dono quando a senha muda | **painel, pendente**: Security notifications → *Password changed* (vem desligado); depende de SMTP próprio para chegar a quem não é da equipe | — |

Efeito aceito (Baixa): quem já está logado e abre um link de confirmação volta ao login (a sessão do link substitui a
dele e é encerrada).

## 6. Decisões e passos que só o dono pode dar

1. **Aplicar 0016–0018 no banco real** (ordem e verificação em §8 e no README). O classificador de permissões
   negou o `apply_migration` da 0016; o caminho seguro é colar no SQL Editor ou autorizar o MCP explicitamente.
2. **Cadastro público.** Hoje qualquer pessoa pode criar conta. Só existe um usuário. Para fechar
   (Authentication → Sign In / Providers → desligar *Allow new users to sign up*) a Mariana precisa já ter conta:
   criar antes por Authentication → Users → *Add user* (ou *Invite*), e o resto entra por convite.
3. **Rotacionar a secret key** do Supabase (foi colada em conversa) e desativar as chaves *legacy*.
4. **Vercel:** cadastrar `RECOVERY_COOKIE_SECRET` e `SITE_URL` em *Production* e *Preview* antes do próximo deploy
   (as duas são **obrigatórias em produção**: sem elas a recuperação de senha e o cadastro dão erro, de propósito).
   Gerar o segredo com `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
5. **Supabase → Authentication:** *Confirm email* ligado (senão o cadastro revela quais e-mails já existem);
   *Secure password change* ligado (exige reautenticação recente para trocar a senha); Redirect URLs sem curinga
   amplo; os templates de e-mail com o link `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/redefinir-senha`
   (e `type=email&next=/onboarding` para o cadastro); senha mínima 12, CAPTCHA, SMTP próprio, limites de taxa;
   *Leaked password protection* exige plano Pro. MFA (TOTP) é opcional e recomendado.
6. **Plano do Supabase e backups.** Sem plano pago não há restauração a um ponto no tempo: definir a rotina
   (exportar CSV pelo app + `pg_dump` + testar a restauração uma vez).
7. **0019 (ciclo de vida):** regras para sair da família, remover membro, destino dos registros individuais e das
   transferências; se algum dia um usuário poderá estar em mais de uma família (isso desfaz o `unique (user_id)`).
8. **Retenção da auditoria** e LGPD (termos, "exportar meus dados", "excluir minha conta").

## 7. MCP e permissões do Claude Code

Achados da auditoria de configuração. **Nada disto foi alterado**: as permissões do agente só mudam por decisão do
dono, nunca porque um relatório de agente pediu.

| Gravidade | Achado |
|---|---|
| Alta | O conector **claude.ai Supabase** está ativo nas sessões, sem `project_ref` e sem `read_only`: enxerga a organização inteira (outros projetos) e ignora o escopo do `.mcp.json`. |
| Alta | O MCP do projeto (`.mcp.json`) não tem `read_only` e liga `functions` e `branching`: DDL/DML livres, `deploy_edge_function` (roda com a service role), criar/mesclar branch. O repositório não tem Edge Functions. |
| Média | `settings.local.json`: `Read(//c/Users/afons/**)` libera ler o perfil inteiro sem pergunta (inclui `~/.clasprc.json` e `~/.claude/.credentials.json`); `Bash(node -e ' *)` aprova JS arbitrário e contorna os `deny`; `enableAllProjectMcpServers: true` aprova qualquer servidor novo do `.mcp.json` versionado. |
| Baixa | `ask` cobre só `supabase db *` e `supabase migration *`; `disableBypassPermissionsMode` não definido; o agente pode editar as próprias travas. |
| Info | `package.json` da raiz declara `@supabase/ssr` e `@supabase/supabase-js` que nada na raiz usa. |

Caminhos de prompt injection reais neste app: memo de extrato importado (OFX/CSV), descrições e itens digitados
por qualquer membro (o produto prevê trisal e grupos), nome de arquivo de comprovante, JSON da auditoria e os logs
da API (caminho e *user-agent* são controlados por qualquer um na internet).

**Configuração recomendada (a aprovar):**

- `.mcp.json` em modo leitura por padrão:
  `https://mcp.supabase.com/mcp?project_ref=rbgqwkzutixygbuwzcpa&read_only=true&features=docs,database,debugging,development`
- Perfil de escrita só sob demanda (arquivo à parte, `claude --strict-mcp-config --mcp-config .mcp.write.json`).
- `deny` para `mcp__claude_ai_Supabase__*` e para deploy de função/branches; `ask` para `supabase *`.
- Trocar o `Read` amplo por um caminho estreito e negar `~/.clasprc.json` e `~/.claude/.credentials.json`; tirar
  `Bash(node -e ' *)`; `enableAllProjectMcpServers: false`.
- O doc do Supabase não diz se `apply_migration` some ou só falha em `read_only`: conferir em `/mcp` depois.
- Custo: o agente deixa de aplicar migração sozinho (hoje o classificador já a nega com frequência e a colagem no
  SQL Editor é o caminho confiável).

## 8. Como verificar o banco

Antes e depois de aplicar 0016–0018. Cada consulta diz o que esperar.

```sql
-- 0016: anon sem nenhum privilégio em tabela/sequência de public → 0 linhas
select c.relname
  from pg_class c
 where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p','v','m')
   and has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER');

-- 0016: authenticated sem privilégios de estrutura → 0 linhas
select c.relname
  from pg_class c
 where c.relnamespace = 'public'::regnamespace and c.relkind in ('r','p')
   and has_table_privilege('authenticated', c.oid, 'TRUNCATE,REFERENCES,TRIGGER,MAINTAIN');

-- 0016: escrita direta nas tabelas de família fechada → tudo false
select c.relname, has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE') as escreve
  from pg_class c
 where c.relnamespace = 'public'::regnamespace
   and c.relname in ('households','household_members','household_invites');

-- 0016: funções executáveis por anon ou PUBLIC → 0 linhas
select p.oid::regprocedure
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and (has_function_privilege('anon', p.oid, 'EXECUTE')
        or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.grantee = 0 and a.privilege_type = 'EXECUTE'));

-- 0016: as 10 funções do app continuam executáveis por authenticated → 10 linhas, todas true
select p.oid::regprocedure, has_function_privilege('authenticated', p.oid, 'EXECUTE') as ok
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.proname in ('accept_invite','create_household','create_invite','revoke_invite','is_household_member',
                     'can_see_resp','contas_com_saldo','ajustar_saldo_conta','aprovar_fornecedor','pode_usar_comprovante');

-- 0016: um usuário por família → 1 linha
select indexname from pg_indexes where indexname = 'household_members_user_uk';

-- 0016: privilégios padrão de função → uma linha global (schema '-') só com o dono, e a de public sem anon
select defaclrole::regrole, defaclnamespace::regnamespace, defaclacl
  from pg_default_acl where defaclobjtype = 'f' and defaclrole = 'postgres'::regrole;

-- 0017: 7 chaves compostas e 6 gatilhos de autoria (tgenabled = 'O')
select conrelid::regclass, conname from pg_constraint where conname like '%familia_fk';
select tgrelid::regclass, tgname, tgenabled::text from pg_trigger where tgname = 'exigir_autor' and not tgisinternal;

-- 0016 e 0018: 10 restrições de limite, todas validadas (convalidated = true)
select conrelid::regclass, conname, convalidated from pg_constraint
 where conname in ('households_name_ck','profiles_nome_ck','lancamentos_textos_ck','lancamentos_datas_ck',
                   'lancamentos_parcelas_ck','categorias_nomes_ck','formas_pagamento_nome_ck',
                   'recorrentes_textos_ck','provisoes_textos_ck','provisoes_datas_ck');
```

Depois: rodar o *Security Advisor* do Supabase (Database → Advisors) e abrir o app com a conta real para conferir
login, Início, Extrato, lançar uma despesa, a lista de compras e um convite de teste. Se algo quebrar por permissão,
o erro aparece como "permission denied for ..." e aponta a função ou a tabela a devolver.

**O teste local de Postgres NÃO roda PostgREST**, então não prova que as consultas com relação embutida funcionam.
Depois de aplicar a 0017, abra **Planejar → Fixos** e lance um fixo (usa `.select("*, formas_pagamento(nome)")` em
`orcamento/actions.ts`): se aparecer "more than one relationship was found" (PGRST201), sobrou uma chave simples e
duplicada. A primeira versão da 0017 as mantinha junto das compostas e teria quebrado exatamente isso; a revisão de
03/11 (commit `a90e286`) as faz sair na mesma migração.

## 9. Se uma chave vazar

1. Supabase → Project Settings → API Keys: criar a nova e **revogar** a antiga (a revogação é o que vale).
2. Atualizar a variável na Vercel e fazer novo deploy; conferir `.env.local`.
3. Authentication → Users e a tabela `auditoria`: procurar acessos e alterações que ninguém reconhece.
4. Se a chave era `service_role` ou de conta: trocar a senha do Supabase, do GitHub e da Vercel e encerrar sessões.
5. `RECOVERY_COOKIE_SECRET` vazou: trocar o valor na Vercel (encerra os cookies de recuperação em curso, sem outro efeito).

## 10. Fontes

- Supabase MCP (escopo, `read_only`, grupos de ferramentas): https://supabase.com/docs/guides/getting-started/mcp
  e https://supabase.com/mcp
- Permissões e precedência `deny` → `ask` → `allow` do Claude Code: https://code.claude.com/docs/en/permissions
- Boletim de segurança do Next de 14/10/2026: https://nextjs.org/blog/nextjs-security-update-october-14-2026
- Server Actions, DoS: https://github.com/vercel/next.js/security/advisories/GHSA-p3m5-59mp-jv5r
- Otimização de imagem com SVG, RCE: https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw
- Privilégios padrão do PostgREST/Supabase e `TRUNCATE` fora da RLS: documentação de *Hardening the Data API*
  e *Row Level Security* do Supabase.
