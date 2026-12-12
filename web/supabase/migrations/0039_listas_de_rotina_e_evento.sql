-- ═══════════════════════════════════════════════════════════════
-- Listas de rotina e de evento, participantes e observação no item.
-- Exige a 0030 (listas restritas) e a 0020 (unique (id, household_id) em household_members). Numa transação.
-- Só aditiva: o app antigo ignora as colunas e a tabela novas. As listas que já existem viram 'rotina' (default).
--
--  • listas_compras.tipo / data_evento / orcamento: só quem criou a lista altera (a policy "compartilhar" da 0030 já
--    limita o UPDATE ao criador; aqui só entram os privilégios por coluna, sem policy nova).
--  • lista_participantes: quem divide a conta daquela lista. `membro_id` nulo = pessoa de fora, sem conta no app.
--    Participar NÃO dá acesso à lista: quem vê continua decidido por compartilhada_com. A tabela herda a visibilidade
--    da lista, como itens_compra.
--  • itens_compra.obs: observação livre do item.
-- Sem gatilho de auditoria, como listas e itens (0012): não é dado financeiro.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regprocedure('public.can_see_lista(uuid,uuid,uuid[])') is null
     or not exists (select 1 from pg_constraint where conname = 'household_members_id_household_uk') then
    raise exception 'A 0039 exige as migrations 0020 e 0030 aplicadas antes.';
  end if;
end
$$;

alter table public.listas_compras
  add column if not exists tipo text not null default 'rotina' check (tipo in ('rotina', 'evento')),
  add column if not exists data_evento date check (data_evento between date '2000-01-01' and date '2100-12-31'),
  add column if not exists orcamento numeric(12, 2) check (orcamento > 0 and orcamento < 1000000);

grant update (tipo, data_evento, orcamento) on public.listas_compras to authenticated;

alter table public.itens_compra
  add column if not exists obs text check (char_length(obs) between 1 and 200);

grant update (obs) on public.itens_compra to authenticated;

create table public.lista_participantes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  lista_id uuid not null,
  membro_id uuid,
  nome text not null check (char_length(nome) between 1 and 40),
  -- Peso na divisão "por partes": um casal que conta como dois = 2.
  partes smallint not null default 1 check (partes between 1 and 20),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  foreign key (lista_id, household_id)
    references public.listas_compras (id, household_id) on delete cascade,
  foreign key (membro_id, household_id)
    references public.household_members (id, household_id) on delete cascade
);
create unique index lista_participantes_nome_ux on public.lista_participantes (lista_id, lower(nome));
create unique index lista_participantes_membro_ux on public.lista_participantes (lista_id, membro_id) where membro_id is not null;

alter table public.lista_participantes enable row level security;
-- O subselect passa pela RLS de listas_compras de quem pergunta: lista invisível = participantes invisíveis.
create policy "lista_participantes: ler" on public.lista_participantes
  for select using (exists (
    select 1 from public.listas_compras l
     where l.id = lista_participantes.lista_id and l.household_id = lista_participantes.household_id));
create policy "lista_participantes: criar" on public.lista_participantes
  for insert with check (
    created_by = (select auth.uid())
    and exists (
      select 1 from public.listas_compras l
       where l.id = lista_participantes.lista_id and l.household_id = lista_participantes.household_id));
create policy "lista_participantes: mudar" on public.lista_participantes
  for update
  using (exists (
    select 1 from public.listas_compras l
     where l.id = lista_participantes.lista_id and l.household_id = lista_participantes.household_id))
  with check (exists (
    select 1 from public.listas_compras l
     where l.id = lista_participantes.lista_id and l.household_id = lista_participantes.household_id));
create policy "lista_participantes: tirar" on public.lista_participantes
  for delete using (exists (
    select 1 from public.listas_compras l
     where l.id = lista_participantes.lista_id and l.household_id = lista_participantes.household_id));

revoke all on public.lista_participantes from public, anon, authenticated;
grant select, insert, delete on public.lista_participantes to authenticated;
grant update (partes) on public.lista_participantes to authenticated;

do $$
begin
  if has_table_privilege('anon', 'public.lista_participantes', 'select')
     or has_column_privilege('authenticated', 'public.lista_participantes', 'lista_id', 'UPDATE')
     or has_column_privilege('authenticated', 'public.listas_compras', 'household_id', 'UPDATE') then
    raise exception 'Privilégio indevido nas tabelas de compras.';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'lista_participantes') <> 4 then
    raise exception 'lista_participantes deve ter exatamente 4 policies.';
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
