---
name: supabase-database
description: Regras de banco do FundoAmado (Supabase/Postgres): migrações, RLS, funções, triggers, Storage, e a separação banco real × projeto de teste. Use em qualquer .sql de web/supabase/migrations, mudança de schema, policy, função, ou comando supabase/MCP.
---

# Supabase / PostgreSQL — FundoAmado

Combine com `security-review`. Se tocar família/membro/visibilidade, também `household-domain` + `household-security`; se tocar valores, `financial-domain` + `financial-integrity`.

## Ambientes (leia antes de rodar qualquer comando)
| Alvo | Ref | Onde aparece |
|---|---|---|
| **Banco real** (produção, fundoamado.vercel.app) | `rbgqwkzutixygbuwzcpa` | `web/supabase/.temp/project-ref`, `web/.env.local.producao-backup` |
| **FundoAmado-teste** | `pcqloubofvswgyaeaxud` | `web/.env.local`, `web/.env.staging` (`npm run dev:staging`), **`.mcp.json` (MCP `supabase`, `read_only=true`)** |

- O vínculo do CLI em `web/supabase/` é o banco real. **Nunca** rode `supabase link`, `db push`, `migration up/repair`, `db reset` ou `--remote` sem o dono autorizar naquele turno.
- O MCP `supabase` do projeto (`.mcp.json`) está preso ao **teste** (`project_ref`) e **somente leitura** (`read_only=true`): escrita nele não existe. Para escrever no teste, o dono remove `read_only` conscientemente. O conector da conta `claude_ai_Supabase` **não** é preso a um projeto: suas ferramentas de escrita estão em `deny` no `settings.json`; use-o só para leitura e **nunca** o aponte para o real sem pedir.
- Testar migração: banco local (`npx supabase db start`, precisa de Docker) ou cópia temporária **fora** de `web/supabase/` vinculada só ao projeto de teste. Nunca na pasta vinculada ao real.
- Aplicar no real é ação **do dono**: cola no SQL Editor, depois `supabase migration repair --remote --status applied NNNN`. O MCP recusa SQL com DROP/DELETE; não contorne.

## Migrações
- `web/supabase/migrations/NNNN_nome.sql`, sequência (última hoje: `0032`). **Nunca edite migração aplicada**: crie a próxima. Registre a ordem em `web/docs/APLICAR_MIGRACOES.md`/README.
- Nunca apague tabela, coluna, função, policy ou dado só para simplificar. Mudança destrutiva exige plano de dados + autorização.
- Envolva em `begin; … commit;`, idempotente quando possível (`create or replace`, `if not exists`), com comentário do *porquê* no topo (padrão das existentes).
- Backup antes de aplicar no real (`C:\Users\afons\Backups\FundoAmado\`, ver memória `reference_backup_banco`).

## Tabelas e RLS
- Toda tabela nova: `household_id uuid not null`, `enable row level security`, policy `using` **e** `with check` via `is_household_member(household_id)` ou, para dado individual, `can_see_resp(household_id, resp_type, resp_member_id)`.
- Use `(select auth.uid())` nas policies (initplan, migração 0027).
- FK composta `(id, household_id)` quando a filha precisa pertencer à mesma família (padrão de `contas`/`transferencias`).
- Valores: `numeric(12,2)` com `check (valor > 0)` quando couber. Texto com limite e datas com `check` (0018).
- Índice em `(household_id, data)` ou na chave de filtro das telas.
- Funções `security definer`: `set search_path = public`, checam `auth.uid()` e pertencimento, `revoke … from public, anon; grant … to authenticated`.
- Auditoria: tabelas financeiras têm gatilho de auditoria (0010/0024/0032); não os desative. Eles travam restauração de dump (ver memória de backup).
- Storage (comprovantes): bucket privado, caminho prefixado por `household_id`, policy por pertencimento; PDF/imagem, com limite de tamanho.
- Schema cache do PostgREST: depois de DDL no SQL Editor, `notify pgrst, 'reload schema'` se a coluna nova "não existe".

## Checklist de revisão de migração
RLS ligada? policy com `with check`? função com `search_path` e `auth.uid()`? grants revogados de `anon`? índice? idempotente? rollback pensado? testada local/teste? `npx supabase db diff --remote` só leitura, ruído conhecido (16 funções com `\r`).
