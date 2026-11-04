-- ═══════════════════════════════════════════════════════════════
-- Divisão da casa — quem pagou, a parte de cada um e os acertos (R12; decisões de 04/11/2026 em
-- docs/VISAO_PRODUTO.md §6). Rode depois da 0019 (exige 0010, 0011 e 0016). Numa transação. Aditivo: colunas que
-- nascem nulas, uma tabela e uma função; nada existente muda e o app de antes segue igual.
--
--  • pago_por (lançamentos e fixos): membro que pagou; só em linha do casal; nulo = sem pagador (fica fora da
--    conta). Chave composta: ninguém de outra família vira pagador. Sair da família solta o pagador (set null só
--    da coluna).
--  • household_members.parte_pct: parte combinada; nula em alguém = partes iguais. Só muda por definir_partes (o
--    app não escreve em household_members desde a 0016); o gatilho auditar da 0010 registra quem mudou.
--  • acertos: "fulano passou R$ X para ciclano". Da família toda, sem update (errou: exclui e registra de novo).
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regprocedure('public.auditar_alteracao()') is null
     or to_regclass('public.household_members_user_uk') is null
     or not exists (select 1 from pg_constraint where conname = 'recorrentes_id_household_uk') then
    raise exception 'A 0020 exige a 0010, a 0011 e a 0016. Aplique as anteriores antes.';
  end if;
end
$$;

alter table public.household_members
  add constraint household_members_id_household_uk unique (id, household_id); -- alvo das FKs compostas abaixo

-- ── quem pagou ───────────────────────────────────────────────────
alter table public.lancamentos
  add column pago_por uuid,
  add constraint lancamentos_pago_por_familia_fk
    foreign key (pago_por, household_id) references public.household_members (id, household_id)
    on delete set null (pago_por),
  add constraint lancamentos_pago_por_ck check (pago_por is null or resp_type = 'casal') not valid;
alter table public.lancamentos validate constraint lancamentos_pago_por_ck;

alter table public.recorrentes
  add column pago_por uuid,
  add constraint recorrentes_pago_por_familia_fk
    foreign key (pago_por, household_id) references public.household_members (id, household_id)
    on delete set null (pago_por),
  add constraint recorrentes_pago_por_ck check (pago_por is null or resp_type = 'casal') not valid;
alter table public.recorrentes validate constraint recorrentes_pago_por_ck;

-- ── a parte de cada um ───────────────────────────────────────────
alter table public.household_members
  add column parte_pct numeric(5, 2),
  add constraint household_members_parte_ck check (parte_pct is null or parte_pct between 0 and 100) not valid;
alter table public.household_members validate constraint household_members_parte_ck;

-- Grava as partes de TODOS os membros de uma vez (somam 100). Qualquer membro pode chamar: a regra é combinada
-- pelos dois e a troca fica no histórico.
create or replace function public.definir_partes(p_membros uuid[], p_partes numeric[])
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_familia uuid;
begin
  if auth.uid() is null then
    raise exception 'Sessão inválida.';
  end if;
  select household_id into v_familia from household_members where user_id = auth.uid();
  if v_familia is null then
    raise exception 'Sem família.';
  end if;
  -- todos os membros da família, cada um uma vez, e só eles
  if p_membros is null or p_partes is null
     or cardinality(p_membros) <> cardinality(p_partes)
     or cardinality(p_membros) <> (select count(*) from household_members where household_id = v_familia)
     or cardinality(p_membros) <> (select count(distinct m.id) from household_members m
                                    where m.household_id = v_familia and m.id = any (p_membros)) then
    raise exception 'Informe a parte de cada pessoa da família.';
  end if;
  if exists (select 1 from unnest(p_partes) p where p is null or p < 0 or p > 100 or p <> round(p, 2))
     or coalesce((select sum(p) from unnest(p_partes) p), 0) <> 100 then
    raise exception 'As partes precisam somar 100%%.';
  end if;
  update household_members m
     set parte_pct = x.parte
    from unnest(p_membros, p_partes) as x(id, parte)
   where m.id = x.id and m.household_id = v_familia;
end;
$$;
revoke execute on function public.definir_partes(uuid[], numeric[]) from public, anon;
grant execute on function public.definir_partes(uuid[], numeric[]) to authenticated;

-- ── acertos ──────────────────────────────────────────────────────
create table public.acertos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  de_membro uuid not null,
  para_membro uuid not null,
  valor numeric(12, 2) not null check (valor > 0),
  data date not null check (data between date '2000-01-01' and date '2100-12-31'),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  constraint acertos_pessoas_ck check (de_membro <> para_membro),
  constraint acertos_de_familia_fk foreign key (de_membro, household_id)
    references public.household_members (id, household_id) on delete cascade,
  constraint acertos_para_familia_fk foreign key (para_membro, household_id)
    references public.household_members (id, household_id) on delete cascade
);
create index acertos_household_data_idx on public.acertos (household_id, data);

alter table public.acertos enable row level security;
create policy "acertos: ler" on public.acertos
  for select using (public.is_household_member(household_id));
create policy "acertos: registrar" on public.acertos
  for insert with check (public.is_household_member(household_id) and created_by = (select auth.uid()));
create policy "acertos: excluir" on public.acertos
  for delete using (public.is_household_member(household_id));

revoke all on public.acertos from public, anon, authenticated;
grant select, insert, delete on public.acertos to authenticated;

drop trigger if exists auditar on public.acertos;
create trigger auditar after insert or update or delete on public.acertos
  for each row execute function public.auditar_alteracao();
alter table public.acertos enable always trigger auditar;

-- Autoteste: permissões como o cabeçalho promete, senão volta tudo.
do $$
begin
  if has_function_privilege('anon', 'public.definir_partes(uuid[],numeric[])', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.definir_partes(uuid[],numeric[])', 'EXECUTE') then
    raise exception 'definir_partes ficou com o EXECUTE errado.';
  end if;
  if has_table_privilege('authenticated', 'public.acertos', 'UPDATE,TRUNCATE')
     or has_table_privilege('anon', 'public.acertos', 'SELECT,INSERT,UPDATE,DELETE')
     or has_column_privilege('authenticated', 'public.household_members', 'parte_pct', 'UPDATE') then
    raise exception 'Privilégio a mais em acertos ou household_members.';
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
