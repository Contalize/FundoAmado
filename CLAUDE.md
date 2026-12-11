# CLAUDE.md

**FundoAmado** (app "Fundo!"): gestão financeira e planejamento compartilhado de casal/grupo (lançamentos, contas, cartões, orçamento, projetos, compras, divisão da casa, pets). Em `web/`, substitui aos poucos o ERP em Google Apps Script da raiz. **Princípio central:** poucas funções, muito bem feitas; nada sem uso.

## Como trabalhar
1. **Pense antes de codar:** declare suposições; se há mais de uma leitura, apresente-as; se algo é confuso, pare e pergunte; se há caminho mais simples, diga.
2. **Simplicidade:** o mínimo que resolve. Sem recurso, abstração ou configuração não pedidos.
3. **Mudança cirúrgica:** toda linha alterada se liga ao pedido. Não "melhore" código vizinho; código morto alheio, mencione. Limpe só o que a sua mudança deixou órfão.
4. **Meta verificável:** bug → teste que falha, depois passa. Tarefa em vários passos → plano curto com a verificação de cada passo.
5. **Concluído = verificado:** relate o que rodou e o que **não** foi possível testar.
6. **Funcionalidade não some:** antes de remover, esconder, mover ou mudar o jeito de usar (lugar, gesto, número de toques) de uma função listada em `web/docs/FUNCIONALIDADES.md`, pare, diga o antes e o depois e espere o aprovado do dono. Correção de bug que não muda o uso não precisa. Função nova entra na lista no mesmo commit.

## Stack e comandos (dentro de `web/`)
Next.js 16 (App Router, `src/proxy.ts` no lugar de middleware), React 19, TypeScript strict, Tailwind 4 + `globals.css`, `@supabase/ssr`, Vitest. Alias `@/` → `src/`. **Antes de escrever código Next, leia o guia em `web/node_modules/next/dist/docs/`** (ver `web/AGENTS.md`).
- `npm run check` = typecheck + lint + testes · `npm run build` · `npm run dev` · `npm run dev:staging` (banco de teste).
- RTK filtra a saída do Bash. Em revisão de histórico (`git log`) ou busca ampla de impacto, se aparecer `lines omitted` ou `hidden`, use `rtk bypass <comando>` ou `rtk recall <hash>` para ver tudo.
- O `npm test` da **raiz** é o Jest do GAS; não confundir. Se o usuário tem `next start` na porta 3001, o build o quebra: confira e reinicie.

## Estrutura
`web/src/app/(app)/<módulo>/` telas + `actions.ts` · `web/src/lib/` lógica pura testada · `web/src/components/` · `web/supabase/migrations/NNNN_*.sql` · `web/docs/` (visão, segurança, planos) · `web/DESIGN.md` (identidade visual) · `.claude/skills/` · `.claude/agents/`.
Doc de produto: `web/docs/VISAO_PRODUTO.md` (ler antes de módulo de projeto/divisão). **Regra de fase:** nova fase só com a anterior em uso real pelas duas pessoas por 3 semanas (`web/docs/DIAGNOSTICO_GERAL_2026-11.md`).

## Regras críticas (não negociáveis)
- **Banco real = produção.** Real: `rbgqwkzutixygbuwzcpa` (é o vínculo de `web/supabase/`). Teste: `pcqloubofvswgyaeaxud` (`web/.env.local`, `.env.staging` e o `.mcp.json`, este com `read_only=true`). Detalhes: skill `supabase-database`; esteira: skill `release-management`.
- **Migração no real: o Claude aplica, depois de um "aprovado" do dono no turno** (desde 08/12). Só pela CLI, em `web/`: backup `npx supabase db dump --remote` (Docker aberto, arquivo > 0) → `npx supabase db push --dry-run --remote` (lista só os arquivos esperados) → `npx supabase db push --remote --yes` → conferência só de leitura (`migration list --remote`, `db query --remote --read-only`). Só migração **aditiva** já provada no PGlite. O `db push` registra a versão `NNNN`: nada de `migration repair`. MCP do Supabase só para **leitura** (o `apply_migration` dele grava versão por data/hora e bagunça o histórico).
- **Proibido sempre, mesmo com "aprovado":** `db reset` remoto; `DROP TABLE/COLUMN/POLICY/FUNCTION` de objeto que o mesmo arquivo não recria; `TRUNCATE`; `DELETE`/`UPDATE` sem `WHERE`; `migration repair` sem diagnóstico escrito (o que está no banco × no histórico); `git push --force`. Exceção: `drop … if exists X` seguido da recriação de X no mesmo arquivo, dentro de `begin/commit`, citando as duas linhas no plano aprovado.
- **Migração aplicada nunca se edita**; mudança = arquivo novo `NNNN_nome.sql`. Nunca apagar tabela/dado/policy/função para simplificar.
- **Server actions** (`"use server"`): começam com `getHouseholdContext()`, escopam toda query com `.eq("household_id", ctx.householdId)`, `created_by` vem do contexto. Toda tabela nova: RLS + policy `using`/`with check` via `is_household_member`/`can_see_resp`. A validação que vale é a do banco.
- **Dinheiro:** `numeric(12,2)`; rateios/parcelas fecham em centavos; nada duplica nem se perde.
- **Segredos:** só a chave publishable no código; nunca `service_role`, token ou `.env*` em arquivo versionado, log ou doc.
- **ERP antigo** (`.gs`/`.html` da raiz, `Código.gs`): em produção, **não tocar** na migração. Deploy dele (`clasp push/deploy`) sempre pede confirmação à parte.
- **Publicar** (Vercel, push, deploy) só com autorização explícita. A Vercel está ligada ao GitHub: **push na `main` = deploy de produção** automático; push de outra branch gera Prévia, que desde 09/12 usa o banco de **teste** (`pcqloubofvswgyaeaxud`; variáveis `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `RECOVERY_COOKIE_SECRET`, `SITE_URL` só no escopo `preview`; as de Production ficam só em `production`). Migração que a Prévia exige entra antes no teste: `npx supabase db push --remote=pcqloubofvswgyaeaxud --yes` (backup antes). Vercel só pela API/CLI com `--project fundoamado`; nunca `vercel link` nem `vercel env pull` (gravaria o banco real no `.env.local`). Não mexer nas variáveis de Production. Auth do projeto de teste (Site URL/Redirect URLs) é no painel, com o alias exato da branch, nunca `*.vercel.app`. Ordem: banco primeiro, código depois. Voltar: `vercel rollback` para o deploy anterior.

## Skills (carregue só as que a tarefa pede)
| Tarefa | Skills |
|---|---|
| Tela/CSS/componente | `frontend-design` (+ `web/DESIGN.md`) |
| Página, action, rota Next | `nextjs-architecture` (+ `frontend-design` se visual) |
| SQL, migração, RLS, Storage | `supabase-database` + `security-review` |
| Família, membros, convites, visibilidade | `household-domain` → revisar com `household-security` |
| Dinheiro, saldo, rateio, importação | `financial-domain` → revisar com `financial-integrity` |
| Bug / refatoração | `software-engineering` + skill do domínio |
| Testes | `testing-qa` |
| Revisão antes de concluir | `code-review-fundoamado` (+ subagente `revisor-seguranca` após mexer em migração/actions/auth) |
| Publicar | `release-management` |
Outras: `ponytail*` (resposta enxuta, auditoria), `diagnostico` (causa raiz/prioridade), `ui-ux-pro-max` (consulta de UI), `supabase`, `supabase-postgres-best-practices`. Subagentes: `arquiteto-plano` (planejar antes de editar), `revisor-seguranca`, `avaliador-produto`, `consultor-negocios`.

## Validação antes de concluir
`npm run check` → `npm run build` (se tocou rota/config) → revisão (`code-review-fundoamado`) → segurança se tocou SQL/actions/auth/proxy → docs atualizadas (`web/docs/SEGURANCA.md`, `APLICAR_MIGRACOES.md`).

## Contexto do ERP antigo (raiz)
GAS + Google Sheets (`Código.gs`, `Index/Views/Styles/Scripts.html`); sheets LANCAMENTOS, CONFIG, ORCAMENTO, CENTROS_CUSTO, COTACOES, EMPRESTIMOS, TAREFAS, RECORRENTES, PROVISOES, METAS, FASES_REFORMA, LUA_DE_MEL, ACERTOS. Deploy: `npx clasp push` → GAS Editor → Deploy → New version. Serve de referência funcional para o `web/`.

Setup do ambiente Claude Code, ferramentas avaliadas e como reverter: `web/docs/CLAUDE_CODE_SETUP.md`.
