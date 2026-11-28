---
name: household-domain
description: Regras de negócio de família/casal do FundoAmado (households, membros, convites, dado compartilhado × individual, visibilidade). Use ao mexer em família, membros, convites, permissões, onboarding ou em qualquer tabela com resp_type/resp_member_id.
---

# Domínio: família (household)

Código: `src/lib/household.ts` (`getHouseholdContext`), `convites.ts`, `convite-actions.ts`, `cadastros.ts`; SQL: `0001` (households/members), `0003_privacidade.sql`, `0016_acesso_minimo.sql`, `0020_divisao_da_casa.sql`.

## Modelo
- `households` (nome, `max_members`) ← `household_members` (`user_id`, `role`, `joined_at`, `parte_pct` da Divisão) ← `profiles`. Convite: `household_invites`.
- `role` é `'owner'` ou `'member'`; `max_members` vai de 2 a 10 (0006). Convite (`household_invites`): `expires_at`, uso único (`used_at`/`used_by`), respeita o limite.
- O app aceita **casal, trisal ou qualquer grupo** (`max_members`); nunca assuma 2 pessoas. A pessoa pertence a uma família hoje (usa-se a mais antiga, `joined_at`).
- `ctx.memberId` = id do usuário em `household_members` = "dono" do que é individual.

## Compartilhado × individual (regra de ouro)
Cada linha de dado tem `resp_type`:
- `'casal'` → qualquer membro da família vê e edita.
- `'member'` + `resp_member_id` → **só aquele membro** vê (`can_see_resp`). Check no banco: `member` exige `resp_member_id` e `split_pct` nulo.
Vale para lançamentos, projetos, metas, tarefas, contas, cartões, receitas fixas. Tabela nova com dado financeiro/pessoal **deve** decidir isto e usar `can_see_resp`.

## Regras
- Pertencimento é verificado no banco (`is_household_member`, `can_see_resp`), não só na tela.
- Agregados (dashboard, totais, Divisão) devem respeitar a visibilidade: o total do casal não pode vazar valor individual do outro; use as RPCs/consultas já existentes, não some tudo no cliente.
- Convite: token de uso limitado, expira, respeita `max_members`, não revela se o e-mail já tem conta. Aceitar convite = virar membro da família, sem acesso retroativo ao individual dos outros.
- Sair/remover membro: dado `'casal'` fica; dado individual de quem saiu não passa a ser visível aos demais sem decisão explícita. Qualquer mudança aqui pede o dono decidir.
- Família sem membros ou erro de leitura **lança**, não finge "sem família" (testado em `household.test.ts`).
- Termos: aceite versionado por pessoa (`termos_aceites`); versão nova exige novo aceite.

## Ao mexer
Rode `household-security` em seguida. Testes obrigatórios: dois membros da mesma família e um usuário de outra (ver `testing-qa`).
