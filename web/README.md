# Fundo! — App Web (Fase 3: Planejamento)

Novo app web (Next.js + Supabase) que vai substituir, módulo por módulo, o ERP atual em
Google Apps Script (arquivos `.gs`/`.html` na raiz do repositório, que **continuam
funcionando normalmente e não são tocados** durante a migração).

Intenção do produto, pesquisa (com fontes) e roteiro dos módulos de casamento, reforma, imóvel e
divisão de contas: [`docs/VISAO_PRODUTO.md`](docs/VISAO_PRODUTO.md).

## Rodando localmente

```bash
npm install
cp .env.local.example .env.local   # preencha com os dados do seu projeto Supabase
npm run dev
```

Abra http://localhost:3000 — deve redirecionar para `/login`.

## Estado atual (Fase 1)

- Login, cadastro, esqueci minha senha e redefinir senha (`src/app/(auth)/`, grupo de rotas
  que não muda a URL — continuam em `/login`, `/cadastro`, etc.) via server actions
  (`src/app/(auth)/actions.ts`) com `useActionState`, casca e campos compartilhados em
  `src/components/auth/`.
- `src/app/auth/confirm/route.ts` processa os links de confirmação/recuperação enviados por
  e-mail (ver configuração necessária no painel, abaixo). Um link de recuperação válido seta
  um cookie curto (`src/lib/recovery-cookie.ts`) que é o único jeito de chegar em
  `/redefinir-senha` com permissão de trocar a senha; sem ele, a tela só oferece pedir um
  link novo — uma sessão só por estar logada não basta.
- **`/conta`**: nome de exibição, e-mail (só leitura) e trocar senha (pede a senha atual via
  `signInWithPassword` antes do `updateUser`); "Sair" também está lá, além do cabeçalho.
- Cadastro trata e-mail já cadastrado por `error.code` (não por texto da mensagem); com a
  confirmação de e-mail ligada no painel, o Supabase responde sucesso mesmo pra e-mail já
  existente (proteção contra enumeração) — a tela mostra sempre a mesma mensagem neutra.
- Sessão protegida por `src/proxy.ts` (redireciona para `/login` quem não está
  autenticado, e para `/dashboard` quem já está logado tentando abrir
  login/cadastro/esqueci-senha).
- Casca do app (header + barra de abas) em `src/app/(app)/layout.tsx`, com páginas: Início,
  Contas, Projetos, Planejamento, Tarefas, Convites e Conta.
- Visual portado dos tokens "Liquid Glass" do app atual (`../Styles.html`) para
  `src/app/globals.css`.
- Logout via server action (`src/lib/sessao.ts`), limpa a sessão no servidor.

## Estado atual (Fase 2)

- **Households (famílias)**: cada usuário pertence a uma "família" (`households` +
  `household_members`), pra isolar os dados de casais diferentes — ver
  `supabase/migrations/0001_households_lancamentos.sql`. Sem hard-code de nomes: quem
  aparece no app são os `profiles.display_name` de cada membro.
- **Onboarding** (`/onboarding`): usuário sem família cai aqui — "Criar minha família" ou
  "Tenho um convite" (código gerado pelo outro membro).
- **Lançamentos**: criar (`/lancamentos/novo`), editar (`/lancamentos/[id]/editar`),
  excluir e marcar como pago, com parcelamento (`src/lib/lancamentos.ts`).
- **Histórico** (`/historico`) e **Dashboard** (`/dashboard`): lista e KPIs do mês
  selecionado (total de despesas, a pagar, por categoria, por responsável, recentes).
- Botão "+" da barra de abas agora abre o formulário de novo lançamento.

## Estado atual (Fase 3)

- **Planejamento** (`/orcamento`, aba "Planej."), com 3 abas:
  - **Fixos**: compromissos recorrentes (cadastrar, ativar/desativar, excluir) e botão
    "Lançar" por item ou "Lançar pendentes" do mês. Cada lançamento gerado guarda
    `recorrente_id`, então não duplica se clicar de novo.
  - **Orçamento**: valor mensal por categoria (vale para todo mês) x realizado do mês
    selecionado, com barra e alerta quando estoura.
  - **Provisões**: gastos previstos com data, marcar como paga e excluir.
- Editar recorrente/provisão: descrição, valor, data/dia, categoria e, se for Casal, a
  divisão. O **responsável não muda** (exclua e cadastre de novo). Editar um fixo vale só
  para os próximos lançamentos; os já lançados não mudam. Provisões são listadas por
  `data_prevista` do mês selecionado.

## Estado atual (Fase 4)

- **Projetos** (`/projetos`, migration 0004): casamento, reforma, imóvel, viagem... são só
  projetos com nomes diferentes. Cada um tem orçamento, **etapas** (com % de andamento; o
  status é derivado do %), **fornecedores/cotações** (cotações do mesmo *item* competem:
  aprovar uma recusa as outras, numa RPC atômica) e a aba de **lançamentos** ligados. O
  gasto do projeto é a soma das despesas ligadas (nunca gravado). O formulário de
  lançamento ganhou o campo "Projeto" (só projetos do mesmo responsável). Excluir um
  projeto apaga etapas e cotações; lançamentos e metas ficam, sem o vínculo.
- **Metas** (mesma tela): valor alvo e valor guardado **editado à mão**, projeto opcional.
- **Tarefas** (`/tarefas`, migration 0005): Casal ou individual, com prazo, prioridade,
  status (Pendente/Em andamento/Aguardando/Concluída), projeto e etapa opcionais. "Quem
  faz" (atribuição) é separado de "quem vê" (escopo).
- **Convites** (`/convites`, migration 0006): o limite de pessoas da família fica em
  `households.max_members` (padrão **2**; para um trisal, `update households set
  max_members = 3 ...`), com um convite ativo por vez (código de 12 caracteres),
  revogação e lista de membros. A família é a **unidade de privacidade** (todo membro vê
  o que é "Casal"): colaborador externo (cerimonialista, pais, empreiteiro) não entra como
  membro; o acesso dele será por projeto, numa migration futura.
- Escopo (Casal/individual) de projeto e de tarefa **não muda** depois de criado; para
  trocar, exclua e crie de novo.
- Fora da v1: upload de arquivo da cotação (Supabase Storage), comentários e valor
  estimado nas tarefas, edição de nome/valor de etapa, cotação e meta (exclua e recadastre).

## Privacidade (0003)

O que é do **Casal** os dois membros veem; o que é de **um membro** só esse membro vê
(RLS via `can_see_resp`, em lançamentos, recorrentes, provisões e — nas migrations 0004 e
0005 — projetos, metas e tarefas). O responsável individual é sempre o próprio usuário — o
servidor ignora qualquer outro id. Consequência: Dashboard, Histórico e o "realizado" do
Orçamento mostram, pra cada um, o Casal + o que é seu, então os totais dos dois podem
diferir. Um lançamento do Casal só vira individual por quem o criou (trigger).

**Fora do escopo ainda**: Empréstimos, Acertos, saldo de equidade, relatórios por
e-mail — fases seguintes do roteiro.

## Rodar a migração do banco (obrigatório antes de usar)

1. Painel do Supabase → **Database → SQL Editor → New query**.
2. Cole e rode, **um arquivo por vez e nesta ordem** (cada um roda numa transação: se der
   erro, nada dele é aplicado):
   1. `0001_households_lancamentos.sql`
   2. `0002_planejamento.sql` (tabelas `orcamentos`, `recorrentes` e `provisoes`)
   3. `0003_privacidade.sql` (exige a 0002)
   4. `0004_projetos.sql` (exige a 0003; projetos, etapas, cotações, metas e
      `lancamentos.projeto_id`)
   5. `0005_tarefas.sql` (exige a 0004)
   6. `0006_convites.sql` (só exige a 0001; rode o preflight no cabeçalho do arquivo antes)

   Se o app responder "Could not find the table/function ... in the schema cache" depois
   de aplicar, rode `NOTIFY pgrst, 'reload schema';`. O código novo funciona antes de cada
   migration (as telas novas avisam que falta aplicar), então dá para aplicar aos poucos.

   **Atenção:** enquanto a 0003 não estiver aplicada, "Só eu" **não esconde nada** do
   parceiro (as policies antigas só checam se é membro da família); para projetos, metas e
   tarefas vale o mesmo até a 0004/0005. Aplique a 0003 antes de o parceiro usar o app.
   A 0006 descarta os convites pendentes (gere um novo depois): os antigos tinham 8
   caracteres e `accept_invite` passa a aceitar só os de 12.
3. Confirme que as tabelas `profiles`, `households`, `household_members`,
   `household_invites`, `categorias`, `formas_pagamento` e `lancamentos` apareceram em
   **Table Editor**.

Sem isso, o app carrega mas qualquer tela que dependa de dados (onboarding, dashboard,
histórico, lançamentos) vai dar erro — as tabelas ainda não existem no banco.

## Saber quais migrations já rodaram

O SQL é colado no painel, então não existe tabela de histórico. Confira pelo que cada
migration cria: rode no SQL Editor e veja qual coluna vem `false` (essa ainda não foi aplicada).
Mostre o resultado antes de qualquer migration nova.

```sql
select
  to_regclass('public.lancamentos') is not null                                as "0001 households e lançamentos",
  to_regclass('public.orcamentos') is not null
    and to_regclass('public.recorrentes') is not null
    and to_regclass('public.provisoes') is not null                            as "0002 planejamento",
  to_regprocedure('public.can_see_resp(uuid, text, uuid)') is not null         as "0003 privacidade",
  to_regclass('public.projetos') is not null
    and to_regclass('public.projeto_etapas') is not null
    and to_regclass('public.metas') is not null                                as "0004 projetos",
  to_regclass('public.tarefas') is not null                                    as "0005 tarefas",
  to_regprocedure('public.revoke_invite(uuid, uuid)') is not null              as "0006 convites";
```

## Aplicar uma migration nova (staging → banco real)

1. Crie `supabase/migrations/NNNN_nome.sql` com o próximo número. **Nunca edite uma migration
   já aplicada** (o banco real pode divergir do arquivo).
2. Cole no projeto de **staging**. Se o cabeçalho do arquivo tiver um preflight, rode antes.
3. `npm run dev:staging` e teste as telas afetadas com os dois usuários de teste.
4. Só então cole no banco real, na mesma ordem, e rode a query acima para confirmar.
5. "Could not find the table/function … in the schema cache" → `NOTIFY pgrst, 'reload schema';`

**Supabase CLI (opcional, ainda não adotado).** O formato `supabase/migrations` já serve. Como
os bancos atuais não têm histórico, antes do primeiro `supabase db push` seria preciso marcar
o que já rodou (`supabase migration repair --status applied <versão>`). Este procedimento
**não foi testado** (a CLI não está instalada aqui), e `.claude/settings.json` pede
confirmação para qualquer `supabase db`/`migration`.

## Configuração necessária no painel do Supabase

1. **Authentication → URL Configuration**: defina Site URL como `http://localhost:3000`
   (troque para o domínio real quando tiver) e adicione `http://localhost:3000/**` em
   Redirect URLs.
2. **Authentication → Email Templates**: os templates "Confirm signup" e "Reset
   Password" precisam apontar para `/auth/confirm` em vez do link padrão do Supabase.
   Edite o `Body` de cada um trocando o link para:
   - **Confirm signup**:
     ```
     {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding
     ```
   - **Reset Password**:
     ```
     {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/redefinir-senha
     ```

Sem isso, os e-mails de confirmação/recuperação são enviados, mas o link neles não vai
achar a rota certa no app. O link de "Reset Password" também é o único jeito de chegar em
`/redefinir-senha` com permissão de trocar a senha — ver "Autenticação" abaixo.

## Staging (projeto Supabase separado)

O `.env.local` aponta para o banco **real** do casal. Para testar migrations e popular
dados sem risco, use um segundo projeto Supabase só de teste:

1. Crie outro projeto no painel do Supabase.
2. Aplique nele as migrations `0001` a `0006`, na ordem (seção acima), e crie **dois
   usuários** (Authentication → Users → Add user, com "Auto Confirm User"); com eles
   dá para testar rateio, divisão do casal e a privacidade "Só eu".
3. Copie `.env.staging.example` para `.env.staging` e preencha com a URL e a chave do
   projeto de teste (`.env.staging` está no `.gitignore`; só os `*.example` são versionados).
4. `npm run dev:staging` roda o app contra o staging: o Node carrega o `.env.staging` e,
   no Next, `process.env` tem prioridade sobre o `.env.local`. `npm run dev` continua no
   banco real.

Antes de gravar qualquer dado, confira o ID do projeto na URL do Supabase.

## Criar um usuário sem passar pelo cadastro

Se preferir não usar a tela `/cadastro` (ela manda e-mail de confirmação): painel do
Supabase → Authentication → Users → Add user, marcando "Auto Confirm User".
