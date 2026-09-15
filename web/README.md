# Finanças do Casal — App Web (Fase 1: esqueleto)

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

- Login com e-mail/senha via Supabase Auth (`src/app/login`).
- Sessão protegida por `src/middleware.ts` (redireciona para `/login` quem não está
  autenticado, e para `/dashboard` quem já está logado tentando abrir `/login`).
- Casca do app (header + barra de abas) em `src/app/(app)/layout.tsx`, com 6 páginas
  placeholder: Início, Contas, Projetos, Planejamento, Tarefas, Convites.
- Visual portado dos tokens "Liquid Glass" do app atual (`../Styles.html`) para
  `src/app/globals.css`.

**Ainda não há dados reais** (lançamentos, orçamento, etc.) — isso entra na Fase 2 em
diante, junto com a importação do histórico do Google Sheets, módulo por módulo.

## Criar um usuário de teste

No painel do Supabase: Authentication → Users → Add user (e-mail + senha), ou via SQL.
Use esse e-mail/senha para logar em `/login`.
