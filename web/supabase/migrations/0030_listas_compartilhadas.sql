-- ═══════════════════════════════════════════════════════════════
-- Listas de compras compartilhadas com quem o criador escolher (0030).
-- Exige a 0012 (listas_compras, itens_compra) e a 0001 (is_household_member). Numa transação.
-- Aditivo para o app antigo: a coluna nova é NULL (= família inteira), então todas as listas existentes e o código
-- antigo continuam como estavam.
--
--  • compartilhada_com: NULL = toda a família (inclusive quem entrar depois); '{}' = só o criador;
--    '{id,...}' = o criador e esses household_members.id. O criador sempre vê (created_by).
--  • itens_compra herda a visibilidade da lista: a policy consulta listas_compras sob o RLS de quem pergunta.
--  • Nome único por espaço (como cartoes/contas na 0028): um índice só por família revelaria, pelo erro 23505, o
--    nome de uma lista que a pessoa não pode ver.
--  • O criador pode mudar com quem compartilha (UPDATE só da coluna compartilhada_com).
--
-- Limite conhecido: despensa (pantry_items) e catálogo de produtos são da família inteira. O app não grava neles o que
-- vem de lista restrita, mas o que já estiver lá, ou for digitado direto na despensa, a família vê.
--
-- ORDEM: aplicar esta migração ANTES de publicar o app: o código novo grava compartilhada_com e filtra por ela.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regclass('public.listas_compras') is null or to_regclass('public.itens_compra') is null then
    raise exception 'A 0030 exige a 0012 (listas_compras e itens_compra). Aplique-a antes.';
  end if;
  if to_regprocedure('public.is_household_member(uuid)') is null then
    raise exception 'A 0030 exige a 0001 (is_household_member). Aplique-a antes.';
  end if;
end
$$;

-- ── coluna (NULL nas linhas existentes = família inteira: o backfill é o próprio default) ──
alter table public.listas_compras add column compartilhada_com uuid[];
alter table public.listas_compras
  add constraint listas_compras_compartilhada_ck
  check (compartilhada_com is null or cardinality(compartilhada_com) <= 10) not valid;
alter table public.listas_compras validate constraint listas_compras_compartilhada_ck;

-- ── a regra num ponto só ─────────────────────────────────────────
-- m.household_id = família da linha: um id de outra família no array nunca casa (não vaza entre famílias).
create or replace function public.can_see_lista(
  target_household_id uuid,
  target_created_by uuid,
  target_compartilhada_com uuid[]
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
      and (
        target_compartilhada_com is null
        or target_created_by = m.user_id
        or m.id = any (target_compartilhada_com)
      )
  );
$$;

revoke execute on function public.can_see_lista(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.can_see_lista(uuid, uuid, uuid[]) to authenticated;

-- ── policies de listas_compras ───────────────────────────────────
drop policy if exists "listas_compras: ler" on public.listas_compras;
drop policy if exists "listas_compras: criar" on public.listas_compras;
drop policy if exists "listas_compras: apagar" on public.listas_compras;
drop policy if exists "listas_compras: compartilhar" on public.listas_compras;

create policy "listas_compras: ler" on public.listas_compras
  for select using (public.can_see_lista(household_id, created_by, compartilhada_com));
create policy "listas_compras: criar" on public.listas_compras
  for insert with check (
    public.can_see_lista(household_id, created_by, compartilhada_com)
    and created_by = (select auth.uid())
  );
-- Só quem criou muda com quem a lista é compartilhada; created_by e household_id nem têm privilégio de UPDATE.
create policy "listas_compras: compartilhar" on public.listas_compras
  for update
  using (created_by = (select auth.uid()) and public.is_household_member(household_id))
  with check (created_by = (select auth.uid()) and public.is_household_member(household_id));
-- Lista da família: qualquer membro apaga (como antes). Lista restrita: só quem a criou (os itens vão junto, em cascata).
create policy "listas_compras: apagar" on public.listas_compras
  for delete using (
    public.can_see_lista(household_id, created_by, compartilhada_com)
    and (compartilhada_com is null or created_by = (select auth.uid()))
  );

grant update (compartilhada_com) on public.listas_compras to authenticated;

-- ── nome único por espaço ────────────────────────────────────────
-- O unique antigo é achado pelas colunas, não pelo nome: se o banco real divergir, o bloco acha do mesmo jeito.
do $$
declare c text;
begin
  select con.conname into c
    from pg_constraint con
   where con.conrelid = 'public.listas_compras'::regclass
     and con.contype = 'u'
     and (select array_agg(a.attname::text order by a.attname)
            from pg_attribute a
           where a.attrelid = con.conrelid and a.attnum = any (con.conkey)) = array['household_id', 'nome'];
  if c is not null then
    execute format('alter table public.listas_compras drop constraint %I', c);
  end if;
end
$$;
-- Hoje todas as linhas têm NULL: o 1º índice é exatamente a regra antiga, não há como falhar sobre os dados atuais.
create unique index listas_compras_nome_familia_ux
  on public.listas_compras (household_id, nome) where compartilhada_com is null;
create unique index listas_compras_nome_pessoal_ux
  on public.listas_compras (household_id, created_by, nome) where compartilhada_com is not null;

-- ── policies de itens_compra: herdam da lista ────────────────────
-- O subselect passa pelo RLS de listas_compras (de quem consulta): lista invisível = item invisível.
drop policy if exists "itens_compra: ler" on public.itens_compra;
drop policy if exists "itens_compra: criar" on public.itens_compra;
drop policy if exists "itens_compra: marcar" on public.itens_compra;
drop policy if exists "itens_compra: apagar" on public.itens_compra;

create policy "itens_compra: ler" on public.itens_compra
  for select using (exists (
    select 1 from public.listas_compras l
     where l.id = itens_compra.lista_id and l.household_id = itens_compra.household_id));
create policy "itens_compra: criar" on public.itens_compra
  for insert with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.listas_compras l
       where l.id = itens_compra.lista_id and l.household_id = itens_compra.household_id));
create policy "itens_compra: marcar" on public.itens_compra
  for update
  using (exists (
    select 1 from public.listas_compras l
     where l.id = itens_compra.lista_id and l.household_id = itens_compra.household_id))
  with check (exists (
    select 1 from public.listas_compras l
     where l.id = itens_compra.lista_id and l.household_id = itens_compra.household_id));
create policy "itens_compra: apagar" on public.itens_compra
  for delete using (exists (
    select 1 from public.listas_compras l
     where l.id = itens_compra.lista_id and l.household_id = itens_compra.household_id));

-- ── autoteste ────────────────────────────────────────────────────
do $$
begin
  if has_function_privilege('anon', 'public.can_see_lista(uuid, uuid, uuid[])', 'execute') then
    raise exception 'can_see_lista não pode ser executável pelo anon.';
  end if;
  if has_column_privilege('authenticated', 'public.listas_compras', 'household_id', 'UPDATE')
     or has_column_privilege('authenticated', 'public.listas_compras', 'created_by', 'UPDATE') then
    raise exception 'Privilégio indevido de UPDATE em listas_compras.';
  end if;
  -- Policies somam por OR: uma sobra com outro nome (criada à mão, pelo painel) anularia a privacidade.
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'listas_compras') <> 4
     or (select count(*) from pg_policies where schemaname = 'public' and tablename = 'itens_compra') <> 4 then
    raise exception 'listas_compras e itens_compra devem ter exatamente 4 policies cada. Confira pg_policies e apague a sobra.';
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
