# CLAUDE.md

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

---

## Project Context

App financeiro do casal Afonso & Mariana — Google Apps Script + Google Sheets.

**Princípio central:** poucas funções, mas muito bem feitas. Não adicionar o que não tem uso.

**Stack:** GAS (Código.gs), HTML templates (Index + Views), CSS (Styles.html), JS (Scripts.html).

**Sheets:** LANCAMENTOS, CONFIG, ORCAMENTO, CENTROS_CUSTO, COTACOES, EMPRESTIMOS, TAREFAS, RECORRENTES, PROVISOES, METAS, FASES_REFORMA, LUA_DE_MEL, ACERTOS.

**Deploy:** `npx clasp push` → GAS Editor → Deploy → New version.

### Web (`web/`) — app "Fundo!", migração em andamento para Next.js + Supabase

Os `.gs`/`.html` da raiz seguem em produção e não são tocados pela migração; servem de referência funcional. Fases e decisões: `web/README.md`.

**Visão de produto e pesquisa:** `web/docs/VISAO_PRODUTO.md` — intenção do app (casal, trisal, qualquer grupo; casamento, reforma, imóvel, lua de mel; automação, mínimo de ação do usuário), pesquisa com fontes e roteiro. Ler antes de propor módulo de projeto/divisão de contas; registrar nova pesquisa lá, com fonte. **Regra de entrada de fase:** cada nova fase ou módulo só começa com a fase anterior em uso real pelas duas pessoas por 3 semanas seguidas (medido pela consulta semanal de contagens em `web/docs/DIAGNOSTICO_GERAL_2026-11.md`).

**Stack:** Next.js 16 (App Router; `src/proxy.ts` no lugar de middleware), React 19, TypeScript strict, Tailwind 4, `@supabase/ssr`. Alias `@/` → `src/`. Antes de escrever código Next, ler `web/AGENTS.md` (docs em `web/node_modules/next/dist/docs/`).

**Verificação** (rodar dentro de `web/`): `npm run check` (roda `typecheck` + `lint` + Vitest), `npm run build`. O `npm test` da raiz é o Jest do GAS.

**Env:** `web/.env.local` (modelo em `.env.local.example`). Só a chave publishable no código; nunca `service_role`.

**Migrações:** `web/supabase/migrations/NNNN_nome.sql`, numeradas em sequência. Supabase CLI em `web/` (`npx supabase`, v3: local por padrão, `--remote` = banco real; precisa do Docker): `db start` sobe o banco local com todas as migrações, `db diff --remote` mostra divergência (16 funções com `\r` são ruído conhecido). O SQL ainda é colado no SQL Editor; depois, `npx supabase migration repair --remote --status applied NNNN` para o histórico não divergir. Mudança de schema = novo arquivo, nunca editar migração já aplicada; registrar a ordem de execução no README. Toda tabela nova: `enable row level security` + policy `using`/`with check` via `is_household_member(household_id)`. Funções `security definer` com `set search_path = public` e checagem de `auth.uid()`.

**Server actions** (`"use server"`): começam com `getHouseholdContext()` e escopam toda query com `.eq("household_id", ctx.householdId)`; `created_by` vem do contexto, não do formulário (padrão em `src/app/(app)/lancamentos/actions.ts`).

**Segurança:** depois de mexer em migrações, actions, auth ou funções expostas do `Código.gs`, rodar o subagente `revisor-seguranca` (`.claude/agents/`). `.claude/settings.json` nega `git reset --hard` e `rm -rf` e pede confirmação para `clasp push`, `clasp deploy` e `supabase db`/`migration`.
