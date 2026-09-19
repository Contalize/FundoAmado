# Fundo! — App Web (Fase 2: households + Lançamentos + Dashboard)

Novo app web (Next.js + Supabase) que vai substituir, módulo por módulo, o ERP atual em
Google Apps Script (arquivos `.gs`/`.html` na raiz do repositório, que **continuam
funcionando normalmente e não são tocados** durante a migração).

## Rodando localmente

```bash
npm install
cp .env.local.example .env.local   # preencha com os dados do seu projeto Supabase
npm run dev
```

Abra http://localhost:3000 — deve redirecionar para `/login`.

## Estado atual (Fase 1)

- Login (`/login`), cadastro (`/cadastro`), esqueci minha senha (`/esqueci-senha`) e
  redefinir senha (`/redefinir-senha`) via Supabase Auth.
- `src/app/auth/confirm/route.ts` processa os links de confirmação/recuperação enviados
  por e-mail (ver configuração necessária no painel, abaixo).
- Sessão protegida por `src/proxy.ts` (redireciona para `/login` quem não está
  autenticado, e para `/dashboard` quem já está logado tentando abrir
  login/cadastro/esqueci-senha).
- Casca do app (header + barra de abas) em `src/app/(app)/layout.tsx`, com 6 páginas
  placeholder: Início, Contas, Projetos, Planejamento, Tarefas, Convites.
- Visual portado dos tokens "Liquid Glass" do app atual (`../Styles.html`) para
  `src/app/globals.css`.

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

**Fora do escopo ainda**: Projeto/Centro de Custo, Empréstimos, Recorrentes, Provisões,
Metas, Acertos, saldo de equidade, relatórios por e-mail — fases seguintes do roteiro.

## Rodar a migração do banco (obrigatório antes de usar)

1. Painel do Supabase → **Database → SQL Editor → New query**.
2. Cole o conteúdo inteiro de `supabase/migrations/0001_households_lancamentos.sql` e
   rode.
3. Confirme que as tabelas `profiles`, `households`, `household_members`,
   `household_invites`, `categorias`, `formas_pagamento` e `lancamentos` apareceram em
   **Table Editor**.

Sem isso, o app carrega mas qualquer tela que dependa de dados (onboarding, dashboard,
histórico, lançamentos) vai dar erro — as tabelas ainda não existem no banco.

## Configuração necessária no painel do Supabase

1. **Authentication → URL Configuration**: defina Site URL como `http://localhost:3000`
   (troque para o domínio real quando tiver) e adicione `http://localhost:3000/**` em
   Redirect URLs.
2. **Authentication → Email Templates**: os templates "Confirm signup" e "Reset
   Password" precisam apontar para `/auth/confirm` em vez do link padrão do Supabase.
   Edite o `Body` de cada um trocando o link para:
   ```
   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/dashboard
   ```
   (no template de "Reset Password", troque `type=email` por `type=recovery` e
   `next=/dashboard` por `next=/redefinir-senha`).

Sem isso, os e-mails de confirmação/recuperação são enviados, mas o link neles não vai
achar a rota certa no app.

## Criar um usuário sem passar pelo cadastro

Se preferir não usar a tela `/cadastro` (ela manda e-mail de confirmação): painel do
Supabase → Authentication → Users → Add user, marcando "Auto Confirm User".
