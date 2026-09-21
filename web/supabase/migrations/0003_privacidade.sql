-- ═══════════════════════════════════════════════════════════════
-- Privacidade — o que é do Casal os dois veem; o que é de um membro
-- só esse membro vê. Vale pra lançamentos, recorrentes e provisões;
-- projetos, metas e tarefas (0004/0005) reaproveitam can_see_resp.
-- Também: trava casal→individual pelo parceiro, check de split_pct
-- (0..100) e leitura do nome do parceiro em profiles.
-- Rode depois da 0001 e da 0002 (as policies abaixo trocam as de
-- lancamentos, recorrentes e provisoes; sem a 0002 o script falha e,
-- por estar numa transação, não muda nada).
-- ═══════════════════════════════════════════════════════════════

begin;

-- Único ponto da regra. 'casal' → qualquer membro da household;
-- 'member' → só o membro dono da linha (resp_member_id). Também
-- garante que resp_member_id pertence à household da própria linha.
create or replace function public.can_see_resp(
  target_household_id uuid,
  target_resp_type text,
  target_resp_member_id uuid
)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from household_members m
    where m.household_id = target_household_id
      and m.user_id = (select auth.uid())
      and (target_resp_type = 'casal' or m.id = target_resp_member_id)
  );
$$;

revoke execute on function public.can_see_resp(uuid, text, uuid) from public, anon;
grant execute on function public.can_see_resp(uuid, text, uuid) to authenticated;

-- with check vale também no update: ninguém reatribui uma linha pro
-- parceiro nem cria uma em nome dele.
drop policy if exists "lancamentos: household crud" on public.lancamentos;
create policy "lancamentos: casal ou dono" on public.lancamentos
  for all using (public.can_see_resp(household_id, resp_type, resp_member_id))
  with check (public.can_see_resp(household_id, resp_type, resp_member_id));

drop policy if exists "recorrentes: household crud" on public.recorrentes;
create policy "recorrentes: casal ou dono" on public.recorrentes
  for all using (public.can_see_resp(household_id, resp_type, resp_member_id))
  with check (public.can_see_resp(household_id, resp_type, resp_member_id));

drop policy if exists "provisoes: household crud" on public.provisoes;
create policy "provisoes: casal ou dono" on public.provisoes
  for all using (public.can_see_resp(household_id, resp_type, resp_member_id))
  with check (public.can_see_resp(household_id, resp_type, resp_member_id));

-- Casal → individual: só quem criou o lançamento. Sem isso um membro edita
-- um lançamento do Casal do parceiro, marca "Eu" e ele some pra quem criou.
-- Individual → Casal continua livre pro dono. (Recorrentes e provisões não têm
-- created_by e a UI não edita o responsável delas; só um PATCH direto no REST.)
create or replace function public.lancamentos_guard_resp()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  -- created_by é a base da regra abaixo: sem isso o parceiro se declara autor primeiro.
  if new.created_by is distinct from old.created_by then
    raise exception 'O autor de um lançamento não pode ser alterado.';
  end if;

  if old.resp_type = 'casal'
     and new.resp_type = 'member'
     and old.created_by <> (select auth.uid()) then
    raise exception 'Só quem criou um lançamento do Casal pode torná-lo individual.';
  end if;
  return new;
end;
$$;

drop trigger if exists lancamentos_guard_resp on public.lancamentos;
create trigger lancamentos_guard_resp
  before update on public.lancamentos
  for each row execute function public.lancamentos_guard_resp();

-- split_pct só fazia sentido entre 0 e 100, mas nada garantia isso no banco
-- (só numeric(5,2)); um POST direto criava um Casal com 250%.
alter table public.lancamentos drop constraint if exists lancamentos_split_pct_faixa;
alter table public.lancamentos add constraint lancamentos_split_pct_faixa
  check (split_pct is null or split_pct between 0 and 100);
alter table public.recorrentes drop constraint if exists recorrentes_split_pct_faixa;
alter table public.recorrentes add constraint recorrentes_split_pct_faixa
  check (split_pct is null or split_pct between 0 and 100);
alter table public.provisoes drop constraint if exists provisoes_split_pct_faixa;
alter table public.provisoes add constraint provisoes_split_pct_faixa
  check (split_pct is null or split_pct between 0 and 100);

-- Nome do parceiro: a 0001 só deixa cada um ler o próprio profile, então
-- o join household_members → profiles vinha null pro outro membro e o
-- nome dele sumia dos rótulos. Só leitura, só de quem divide a household.
drop policy if exists "profiles: household select" on public.profiles;
create policy "profiles: household select" on public.profiles
  for select using (
    exists (
      select 1
      from public.household_members a
      join public.household_members b on b.household_id = a.household_id
      where a.user_id = (select auth.uid())
        and b.user_id = profiles.id
    )
  );

commit;
