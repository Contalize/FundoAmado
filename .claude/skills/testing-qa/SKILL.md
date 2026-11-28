---
name: testing-qa
description: Como testar o FundoAmado (Vitest, supabase-falso, testes de action, permissões, dois membros, isolamento entre famílias, regressão, build). Use ao escrever ou ajustar testes, ao corrigir bug (teste primeiro) ou ao decidir o que verificar antes de concluir.
---

# Testes e QA

## Ferramentas (já existentes; não adicionar framework novo)
- **Vitest 3** em `web/` (`npm test`; `npm run check` = typecheck + lint + testes). Linha de base em 26/11/2026: **76 arquivos, 1103 testes verdes**. O `npm test` da raiz é o Jest do GAS: não confundir.
- Testes ficam ao lado do código: `src/lib/x.test.ts`, `src/app/(app)/<módulo>/actions.test.ts`, `route.test.ts`, `src/proxy.test.ts`.
- `src/test/supabase-falso.ts`: cliente Supabase em memória para testar actions sem rede. Estude um `actions.test.ts` existente antes de escrever o seu.
- CI (`.github/workflows`): `npm run check` + `npm run build` com env falsa.

## Regra de ouro
Bug → **teste que falha primeiro**, depois a correção. Feature → teste do caso feliz **e** do recusado.

## Mapa de cobertura exigida (e onde já existe)
| Cenário | Onde olhar / criar |
|---|---|
| Usuário autenticado acessa a própria família | `household.test.ts`, `*/actions.test.ts` |
| Membro B da mesma família vê o compartilhado, não o individual de A | tem `resp_type` nos testes de `lancamentos/actions`, `orcamento/actions`, `compras/actions`, `cartoes-actions`; **lacuna:** a visibilidade em si é RLS (SQL), sem teste automatizado |
| Outra família não acessa | recusa de id alheio em `transferencia-actions`, `restaurar-actions`, `importar-actions`, `cadastros-actions`, `compras/actions`; RLS só no **projeto de teste** |
| Sem login não entra em rota protegida | `proxy.test.ts`, `src/lib/supabase/middleware.test.ts` |
| Convites respeitam autorização e limite | `convite-actions.test.ts`, `convites.test.ts` |
| Lançamento criar/editar/excluir; transferência e saldo | `lancamentos/actions.test.ts`, `transferencia-actions.test.ts`, `contas-actions.test.ts`, `src/lib/contas.test.ts` |
| Parcelas, rateio, divisão fecham centavos | `divisao.test.ts`, `stress.test.ts` |
| Importação sem duplicar | `importar.test.ts`, `csv.test.ts` |
| Fixos/recorrentes sem duplicar | `fixos.test.ts`, `receitas-fixas-actions.test.ts` |

**Limite honesto:** RLS e triggers são SQL; o Vitest com `supabase-falso` **não** os executa. Para provar RLS, rode contra o banco local (Docker) ou o projeto de teste, com dois usuários. Se não deu para rodar, diga "RLS não testada".

## Interface
Sem framework E2E no repositório. Verificação visual: `npm run dev:staging` (banco de teste) e o navegador via Playwright MCP (`.playwright-mcp/` é ignorado pelo git; prints podem mostrar dados). Conferir 360, 768 e 1280 px, estado vazio, carregando, erro, foco por teclado.

## Antes de concluir
`npm run check` → `npm run build` (se tocou rota/config; cuidado com o `next start` do usuário na 3001) → relatar o que **não** foi testado.
