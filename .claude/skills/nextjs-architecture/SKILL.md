---
name: nextjs-architecture
description: Padrões Next.js 16 / React 19 do FundoAmado (App Router, Server Components, server actions, route handlers, proxy.ts, cache). Use ao criar ou alterar página, layout, action, rota ou carregamento de dados em web/src/app.
---

# Next.js — FundoAmado

**Antes de escrever código Next, leia o guia relevante em `web/node_modules/next/dist/docs/`** (a versão é 16.4; `middleware` virou `src/proxy.ts`; APIs mudaram). Não confie na memória.

## Estrutura real
- `src/app/(auth)/` login/cadastro/recuperação; `src/app/(app)/<módulo>/` telas protegidas (dashboard, lancamentos, orcamento, projetos, compras, casa, pets, cartoes, tarefas, conta…); `onboarding`, `aceitar-termos`, `privacidade`, `termos`.
- `src/components/<módulo>/` componentes do módulo; `src/components/*.tsx` os compartilhados (`ActionForm`, `ConfirmButton`, `PageHead`…). Reutilize antes de criar.
- `src/lib/` lógica pura e testada; `src/lib/supabase/` clientes (`server.ts`, browser) e tipos.
- Proteção de rota: `src/proxy.ts` chama `updateSession` em `src/lib/supabase/middleware.ts` (sessão, aceite dos termos, escolha de módulos; teste em `middleware.test.ts`) + `(app)/layout.tsx` (família/termos). Nunca confie só nisso para autorização de dados.

## Regras
- **Server Component por padrão.** `"use client"` só para estado, efeito, evento ou API do navegador, o mais baixo possível na árvore.
- **Server actions** (`"use server"`, arquivo `actions.ts` do módulo): comece com `getHouseholdContext()`, escope toda query com `.eq("household_id", ctx.householdId)`, `created_by` vem do contexto (nunca do formulário), valide com `form.ts`, devolva erro tratado (`erros.ts`), chame `revalidatePath` do que mudou. Modelo: `(app)/lancamentos/actions.ts`.
- **Carregamento:** consultas independentes em `Promise.all`; `getHouseholdContext` já usa `cache()` por requisição. Selecione só as colunas necessárias.
- **Route handlers** (`route.ts`): autentique e escope como numa action; testes ao lado (`route.test.ts`).
- **Erros/carregamento:** `error.tsx`, `loading.tsx`, `global-error.tsx` existem; mantenha o padrão em módulo novo.
- **Env:** só `NEXT_PUBLIC_SUPABASE_URL` e a chave *publishable* no código. `service_role` nunca. CSP em `next.config.ts` (`CSP_MODO=report` hoje).
- **Teste:** action nova ganha `actions.test.ts` com `src/test/supabase-falso.ts`. Ver skill `testing-qa`.

## Verificação
`npm run check` e `npm run build` em `web/`. Se há `next start` rodando na porta 3001 do usuário, o build o quebra: confira a porta e reinicie depois.
