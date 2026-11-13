-- ═══════════════════════════════════════════════════════════════
-- Convidados do Casamento (RSVP) e Vínculo de Metas (0025)
-- Rode depois da 0024 (exige 0004, 0010, 0017 e 0024). Numa transação. Aditivo.
--
-- 1. `wedding_guests`: lista de convidados e confirmação de presença (RSVP) por grupo/família ligada a um
--    projeto (ex.: Casamento). Isolada por `household_id` (RLS + FK composta com `projetos`), com `GRANT UPDATE`
--    restrito às colunas editáveis, autoria imutável (`exigir_autor`), auditoria (`auditar`) e Realtime ativo.
-- 2. `lancamentos.meta_id`: vínculo opcional entre um lançamento (aporte/resgate) e uma caixinha/meta (`metas`),
--    cumprindo a Regra R11 ("Meta é dinheiro com destino").
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regclass('public.projetos') is null
     or to_regclass('public.metas') is null
     or to_regprocedure('public.auditar_alteracao()') is null
     or to_regprocedure('public.exigir_autor()') is null
     -- 0024 (e 0023): o gatilho auditar em pantry_items. A 0024 recria auditar_alteracao sem o ramo de
     -- wedding_guests; aplicada depois desta, convidados de projeto privado seriam auditados como "casal".
     or not exists (select 1 from pg_trigger
                     where tgname = 'auditar' and tgrelid = to_regclass('public.pantry_items')) then
    raise exception 'A 0025 exige as migrations 0004, 0010, 0017, 0023 e 0024 aplicadas antes.';
  end if;
end
$$;

-- Alvo para FK composta de metas
alter table public.metas
  drop constraint if exists metas_id_household_uk,
  add constraint metas_id_household_uk unique (id, household_id);

-- ── 1) Vínculo opcional de lançamento com Meta (R11) ─────────────
alter table public.lancamentos
  add column if not exists meta_id uuid,
  drop constraint if exists lancamentos_meta_familia_fk,
  add constraint lancamentos_meta_familia_fk
    foreign key (meta_id, household_id)
    references public.metas (id, household_id)
    on delete set null (meta_id);

grant insert (meta_id), update (meta_id) on public.lancamentos to authenticated;

-- Guard de escopo: lançamento ligado a meta tem o MESMO escopo dela (e o select em metas passa pelo RLS).
create or replace function public.guard_meta_escopo()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.meta_id is not null and not exists (
    select 1 from public.metas m
    where m.id = new.meta_id
      and m.household_id = new.household_id
      and m.resp_type = new.resp_type
      and m.resp_member_id is not distinct from new.resp_member_id
  ) then
    raise exception 'A meta precisa ter o mesmo responsável (Casal ou individual) do lançamento.';
  end if;
  return new;
end;
$$;

-- Função de gatilho: ninguém a chama direto (item 4 da 0016).
revoke execute on function public.guard_meta_escopo() from public, anon, authenticated;

drop trigger if exists lancamentos_guard_meta on public.lancamentos;
create trigger lancamentos_guard_meta
  before insert or update of meta_id, resp_type, resp_member_id, household_id
  on public.lancamentos
  for each row execute function public.guard_meta_escopo();

-- ── 2) wedding_guests: Convidados e RSVP por Projeto ─────────────
create table public.wedding_guests (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  projeto_id uuid not null,
  group_name text not null check (btrim(group_name) <> '' and char_length(group_name) <= 100),
  side text not null default 'comum' check (char_length(side) between 1 and 40),
  adults smallint not null default 1 check (adults between 0 and 50),
  children smallint not null default 0 check (children between 0 and 50),
  status text not null default 'pendente' check (status in ('pendente', 'confirmado', 'recusado')),
  dietary_notes text check (dietary_notes is null or char_length(dietary_notes) <= 200),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  constraint wedding_guests_pessoas_ck check (adults + children >= 1),
  constraint wedding_guests_projeto_familia_fk
    foreign key (projeto_id, household_id)
    references public.projetos (id, household_id)
    on delete cascade
);

create index wedding_guests_projeto_idx on public.wedding_guests (projeto_id, household_id);

alter table public.wedding_guests enable row level security;

create policy "wedding_guests: ler" on public.wedding_guests
  for select using (
    public.is_household_member(household_id)
    and exists (select 1 from public.projetos p where p.id = wedding_guests.projeto_id)
  );
create policy "wedding_guests: criar" on public.wedding_guests
  for insert with check (
    public.is_household_member(household_id)
    and exists (select 1 from public.projetos p where p.id = wedding_guests.projeto_id)
    and created_by = (select auth.uid())
  );
create policy "wedding_guests: editar" on public.wedding_guests
  for update
  using (
    public.is_household_member(household_id)
    and exists (select 1 from public.projetos p where p.id = wedding_guests.projeto_id)
  )
  with check (
    public.is_household_member(household_id)
    and exists (select 1 from public.projetos p where p.id = wedding_guests.projeto_id)
  );
create policy "wedding_guests: apagar" on public.wedding_guests
  for delete using (
    public.is_household_member(household_id)
    and exists (select 1 from public.projetos p where p.id = wedding_guests.projeto_id)
  );

revoke all on public.wedding_guests from public, anon, authenticated;
grant select, insert, delete on public.wedding_guests to authenticated;
grant update (group_name, side, adults, children, status, dietary_notes) on public.wedding_guests to authenticated;

create trigger exigir_autor before insert or update of created_by on public.wedding_guests
  for each row execute function public.exigir_autor();

-- Atualiza auditar_alteracao para reconhecer group_name em wedding_guests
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
  if tg_table_name in ('projeto_etapas', 'projeto_fornecedores', 'wedding_guests') then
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
        linha ->> 'title',
        linha ->> 'group_name'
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

drop trigger if exists auditar on public.wedding_guests;
create trigger auditar after insert or update or delete on public.wedding_guests
  for each row execute function public.auditar_alteracao();
alter table public.wedding_guests enable always trigger auditar;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'wedding_guests'
  ) then
    alter publication supabase_realtime add table public.wedding_guests;
  end if;
end
$$;

-- Autoteste
do $$
begin
  if has_column_privilege('authenticated', 'public.wedding_guests', 'household_id', 'UPDATE')
     or has_column_privilege('authenticated', 'public.wedding_guests', 'created_by', 'UPDATE')
     or has_table_privilege('anon', 'public.wedding_guests', 'SELECT,INSERT,UPDATE,DELETE') then
    raise exception 'Privilégio indevido em wedding_guests.';
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
