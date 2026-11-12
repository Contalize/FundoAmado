-- ═══════════════════════════════════════════════════════════════
-- Segurança do Catálogo, Despensa e Casa + Auditoria (0024)
-- Rode depois da 0023 (exige 0010, 0016, 0017, 0020 e 0023). Numa transação. Aditivo.
--
-- O que fecha:
--  1. GRANT UPDATE por coluna nas tabelas da 0023 (`home_inventory`, `chore_schedules`, `couple_events`,
--     `date_ideas` e `pantry_items`): revoga o UPDATE de tabela inteira para que `id`, `household_id`,
--     `created_by` e `created_at` jamais possam ser alterados via PostgREST.
--  2. Chave estrangeira composta em `chore_schedules (assigned_member_id, household_id)`: impede atribuir
--     tarefa doméstica a um membro de outra família.
--  3. Gatilho `exigir_autor` (da 0017) em `acertos` e em todas as tabelas da 0023 com `created_by`.
--  4. Gatilho `auditar` (da 0010) em `products_catalog`, `pantry_items`, `home_inventory`, `chore_schedules`,
--     `couple_events` e `date_ideas`, atualizando `auditar_alteracao()` para extrair `name` e `title` no título
--     do histórico e fixando `search_path = public, pg_temp`.
--  5. `listas_compras` adicionada à publicação `supabase_realtime` junto de `itens_compra` e `pantry_items`.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regprocedure('public.auditar_alteracao()') is null
     or to_regprocedure('public.exigir_autor()') is null
     or to_regclass('public.pantry_items') is null
     or to_regclass('public.acertos') is null then
    raise exception 'A 0024 exige as migrations 0010, 0017, 0020 e 0023 aplicadas antes.';
  end if;
end
$$;

-- ── 1) Privilégio mínimo de UPDATE por coluna nas tabelas da 0023 ──
revoke update on public.pantry_items, public.home_inventory, public.chore_schedules, public.couple_events, public.date_ideas
  from authenticated;

grant update (name, barcode_ean, quantity, min_quantity, unit, expires_on, updated_at)
  on public.pantry_items to authenticated;

grant update (room, name, kind, status, price, purchased_on, warranty_until, maintenance_every_months, next_maintenance_on, invoice_path)
  on public.home_inventory to authenticated;

grant update (title, every_days, assigned_member_id, last_done_on, next_due_on)
  on public.chore_schedules to authenticated;

grant update (title, notes, starts_on, kind)
  on public.couple_events to authenticated;

grant update (title, kind, url, done_on)
  on public.date_ideas to authenticated;

-- ── 2) FK composta em chore_schedules.assigned_member_id ─────────
alter table public.chore_schedules
  drop constraint if exists chore_schedules_assigned_member_id_fkey,
  add constraint chore_schedules_membro_familia_fk
    foreign key (assigned_member_id, household_id)
    references public.household_members (id, household_id)
    on delete set null (assigned_member_id);

-- ── 3) Autoria imutável (exigir_autor da 0017) ───────────────────
do $$
declare
  t text;
begin
  foreach t in array array[
    'acertos', 'products_catalog', 'pantry_items', 'home_inventory',
    'chore_schedules', 'couple_events', 'date_ideas', 'listas_compras', 'itens_compra'
  ]
  loop
    execute format('drop trigger if exists exigir_autor on public.%I', t);
    execute format(
      'create trigger exigir_autor before insert or update of created_by on public.%I
         for each row execute function public.exigir_autor()', t);
  end loop;
end
$$;

-- ── 4) Auditoria: suporta colunas `name` e `title` da 0023 ──────
create or replace function public.auditar_alteracao()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  antigo jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  novo jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  linha jsonb := coalesce(antigo, novo);
  ator uuid := auth.uid();
  resp text := linha ->> 'resp_type';
  resp_membro uuid := nullif(linha ->> 'resp_member_id', '')::uuid;
  v_titulo text;
  v_antes jsonb;
  v_depois jsonb;
begin
  if tg_table_name in ('projeto_etapas', 'projeto_fornecedores') then
    select p.resp_type, p.resp_member_id into resp, resp_membro
      from public.projetos p
     where p.id in ((antigo ->> 'projeto_id')::uuid, (novo ->> 'projeto_id')::uuid)
     order by (p.resp_type = 'member') desc
     limit 1;
    if resp is null then
      select m.id into resp_membro
        from public.household_members m
       where m.household_id = (linha ->> 'household_id')::uuid and m.user_id = ator;
      resp := 'member';
    end if;
  elsif tg_table_name = 'transferencias' then
    select c.resp_type, c.resp_member_id into resp, resp_membro
      from public.contas c
     where c.id in ((antigo ->> 'conta_origem')::uuid, (antigo ->> 'conta_destino')::uuid,
                    (novo ->> 'conta_origem')::uuid, (novo ->> 'conta_destino')::uuid)
       and c.resp_type = 'member'
     limit 1;
  end if;

  if tg_op = 'UPDATE' and novo ->> 'resp_type' = 'member' then
    resp := 'member';
    resp_membro := nullif(novo ->> 'resp_member_id', '')::uuid;
  end if;
  resp := coalesce(resp, 'casal');

  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, antigo -> k), jsonb_object_agg(k, novo -> k)
      into v_antes, v_depois
      from jsonb_object_keys(novo) as k
     where k <> 'updated_at' and (antigo -> k) is distinct from (novo -> k);
    if v_antes is null then
      return null;
    end if;
  else
    v_antes := antigo;
    v_depois := novo;
  end if;

  if tg_table_name = 'household_members' then
    v_titulo := (select pr.display_name from public.profiles pr where pr.id = (linha ->> 'user_id')::uuid);
  else
    v_titulo := left(
      coalesce(
        linha ->> 'titulo',
        linha ->> 'nome',
        linha ->> 'item',
        linha ->> 'descricao',
        linha ->> 'name',
        linha ->> 'title'
      ),
      120
    );
  end if;

  insert into public.auditoria
    (household_id, ator_id, ator_nome, tabela, registro_id, titulo, acao, resp_type, resp_member_id, antes, depois)
  values (
    (linha ->> 'household_id')::uuid,
    ator,
    (select pr.display_name from public.profiles pr where pr.id = ator),
    tg_table_name,
    nullif(linha ->> 'id', '')::uuid,
    v_titulo,
    tg_op,
    resp,
    resp_membro,
    public.auditoria_enxuta(v_antes),
    public.auditoria_enxuta(v_depois)
  );
  return null;
end;
$$;

revoke execute on function public.auditar_alteracao() from public, anon, authenticated, service_role;

do $$
declare
  t text;
begin
  foreach t in array array[
    'products_catalog', 'pantry_items', 'home_inventory',
    'chore_schedules', 'couple_events', 'date_ideas'
  ]
  loop
    execute format('drop trigger if exists auditar on public.%I', t);
    execute format(
      'create trigger auditar after insert or update or delete on public.%I
         for each row execute function public.auditar_alteracao()', t);
    execute format('alter table public.%I enable always trigger auditar', t);
  end loop;
end
$$;

-- ── 5) Realtime também para listas_compras ───────────────────────
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'listas_compras'
  ) then
    alter publication supabase_realtime add table public.listas_compras;
  end if;
end
$$;

-- ── Autoteste de privilégios ─────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array[
    'products_catalog', 'pantry_items', 'home_inventory',
    'chore_schedules', 'couple_events', 'date_ideas'
  ]
  loop
    if has_column_privilege('authenticated', 'public.' || t, 'household_id', 'UPDATE')
       or has_column_privilege('authenticated', 'public.' || t, 'created_by', 'UPDATE')
       or has_table_privilege('anon', 'public.' || t, 'SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'Privilégio indevido de UPDATE ou anon em %.', t;
    end if;
  end loop;
end
$$;

notify pgrst, 'reload schema';

commit;
