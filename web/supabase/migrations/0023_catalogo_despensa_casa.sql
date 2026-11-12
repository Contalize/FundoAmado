-- Catalogo de produtos (EAN), despensa, inventario da casa, rotina de tarefas, agenda e ideias do casal.
-- Rode depois da 0012/0013 (itens_compra) e da 0001 (is_household_member). Numa transacao. Aditivo:
-- tabelas novas + 1 coluna nova em itens_compra; nada existente muda de significado.
--
-- Decisao: o vinculo do casal ja existe como `households` (0001/0006). Aqui o "couple_id/workspace_id" do pedido
-- e `household_id`, com a mesma policy de todo o schema (is_household_member). Caixinhas = `metas` (0004),
-- acerto de contas = `acertos`/divisao (0020): nao sao recriadas.
-- Catalogo por familia (nao global): um catalogo global gravavel por qualquer usuario deixaria um
-- usuario envenenar o nome/preco que o outro ve.

begin;

do $$
begin
  if to_regprocedure('public.is_household_member(uuid)') is null then
    raise exception 'A 0023 exige a 0001 (is_household_member). Aplique-a antes.';
  end if;
  if to_regclass('public.itens_compra') is null then
    raise exception 'A 0023 exige a 0012 (itens_compra). Aplique-a antes.';
  end if;
end
$$;

-- ── products_global_cache: metadados brutos (EAN, nome, marca, imagem) imutaveis apos o 1o insert ──
create table public.products_global_cache (
  barcode_ean text primary key check (barcode_ean ~ '^[0-9]{8,14}$'),
  name text not null check (char_length(name) between 1 and 120),
  brand text check (brand is null or char_length(brand) <= 80),
  image_url text check (image_url is null or (char_length(image_url) <= 500 and image_url ~ '^https://')),
  created_at timestamptz not null default now()
);
alter table public.products_global_cache enable row level security;
create policy "products_global_cache: ler" on public.products_global_cache
  for select to authenticated using (true);
create policy "products_global_cache: criar" on public.products_global_cache
  for insert to authenticated with check (true);
revoke all on public.products_global_cache from public, anon, authenticated;
grant select, insert on public.products_global_cache to authenticated;

-- ── products_catalog (da familia: preco, categoria customizada e historico isolados por RLS) ──
create table public.products_catalog (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  barcode_ean text not null check (barcode_ean ~ '^[0-9]{8,14}$'),
  name text not null check (char_length(name) between 1 and 120),
  brand text check (brand is null or char_length(brand) <= 80),
  category text check (category is null or char_length(category) <= 80),
  image_url text check (image_url is null or (char_length(image_url) <= 500 and image_url ~ '^https://')),
  unit text check (unit is null or char_length(unit) <= 20),
  last_paid_price numeric(12, 2) check (last_paid_price is null or last_paid_price >= 0),
  last_market_name text check (last_market_name is null or char_length(last_market_name) <= 80),
  source text not null default 'manual' check (source in ('manual', 'openfoodfacts', 'cosmos', 'nfce')),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, barcode_ean),
  unique (id, household_id)
);
alter table public.products_catalog enable row level security;
create policy "products_catalog: ler" on public.products_catalog
  for select using (public.is_household_member(household_id));
create policy "products_catalog: criar" on public.products_catalog
  for insert with check (public.is_household_member(household_id) and created_by = (select auth.uid()));
create policy "products_catalog: editar" on public.products_catalog
  for update using (public.is_household_member(household_id)) with check (public.is_household_member(household_id));
create policy "products_catalog: apagar" on public.products_catalog
  for delete using (public.is_household_member(household_id));
revoke all on public.products_catalog from public, anon, authenticated;
grant select, insert, delete on public.products_catalog to authenticated;
grant update (name, brand, category, image_url, unit, last_paid_price, last_market_name, updated_at)
  on public.products_catalog to authenticated;

-- ── itens_compra: EAN do item (liga ao catalogo, sem FK: o item sobrevive ao produto) ──
alter table public.itens_compra
  add column ean text check (ean is null or ean ~ '^[0-9]{8,14}$');
grant insert (ean), update (ean) on public.itens_compra to authenticated;

-- ── pantry_items: estoque; abaixo do minimo = alerta de compra (view pantry_alerts) ──
create table public.pantry_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  barcode_ean text check (barcode_ean is null or barcode_ean ~ '^[0-9]{8,14}$'),
  quantity numeric(10, 2) not null default 0 check (quantity >= 0),
  min_quantity numeric(10, 2) not null default 0 check (min_quantity >= 0),
  unit text check (unit is null or char_length(unit) <= 20),
  expires_on date,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pantry_items_household_idx on public.pantry_items (household_id);
alter table public.pantry_items enable row level security;
create policy "pantry_items: tudo" on public.pantry_items
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
revoke all on public.pantry_items from public, anon, authenticated;
grant select, insert, delete on public.pantry_items to authenticated;
grant update (name, quantity, min_quantity, unit, expires_on, updated_at) on public.pantry_items to authenticated;

-- security_invoker: a view respeita a RLS de quem consulta.
create view public.pantry_alerts with (security_invoker = true) as
  select id, household_id, name, barcode_ean, quantity, min_quantity, unit
  from public.pantry_items
  where min_quantity > 0 and quantity <= min_quantity;
revoke all on public.pantry_alerts from public, anon, authenticated;
grant select on public.pantry_alerts to authenticated;

-- ── home_inventory: enxoval/reforma por comodo, eletrodomesticos, garantia e manutencao ──
create table public.home_inventory (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  room text not null check (char_length(room) between 1 and 40),
  name text not null check (char_length(name) between 1 and 80),
  kind text not null default 'item' check (kind in ('item', 'eletrodomestico', 'reforma', 'enxoval')),
  status text not null default 'desejado' check (status in ('desejado', 'comprado', 'instalado')),
  price numeric(12, 2) check (price is null or price >= 0),
  purchased_on date,
  warranty_until date,
  maintenance_every_months smallint check (maintenance_every_months is null or maintenance_every_months between 1 and 120),
  next_maintenance_on date,
  invoice_path text check (invoice_path is null or char_length(invoice_path) <= 300), -- caminho no Storage (bucket privado)
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
create index home_inventory_household_idx on public.home_inventory (household_id, room);
alter table public.home_inventory enable row level security;
create policy "home_inventory: tudo" on public.home_inventory
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
revoke all on public.home_inventory from public, anon, authenticated;
grant select, insert, update, delete on public.home_inventory to authenticated;

-- ── chore_schedules: rotina de tarefas domesticas ──
create table public.chore_schedules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  every_days smallint not null check (every_days between 1 and 365),
  assigned_member_id uuid references public.household_members (id) on delete set null,
  last_done_on date,
  next_due_on date not null default current_date,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
create index chore_schedules_due_idx on public.chore_schedules (household_id, next_due_on);
alter table public.chore_schedules enable row level security;
create policy "chore_schedules: tudo" on public.chore_schedules
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
revoke all on public.chore_schedules from public, anon, authenticated;
grant select, insert, update, delete on public.chore_schedules to authenticated;

-- ── couple_events: linha do tempo e agenda ──
create table public.couple_events (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  notes text check (notes is null or char_length(notes) <= 500),
  starts_on date not null,
  kind text not null default 'agenda' check (kind in ('marco', 'agenda')), -- marco = linha do tempo (passado/aniversario)
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
create index couple_events_household_idx on public.couple_events (household_id, starts_on);
alter table public.couple_events enable row level security;
create policy "couple_events: tudo" on public.couple_events
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
revoke all on public.couple_events from public, anon, authenticated;
grant select, insert, update, delete on public.couple_events to authenticated;

-- ── date_ideas: lugares, restaurantes e viagens desejados ──
create table public.date_ideas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  kind text not null default 'lugar' check (kind in ('lugar', 'restaurante', 'viagem')),
  url text check (url is null or (char_length(url) <= 500 and url ~ '^https?://')),
  done_on date,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);
create index date_ideas_household_idx on public.date_ideas (household_id, created_at desc);
alter table public.date_ideas enable row level security;
create policy "date_ideas: tudo" on public.date_ideas
  for all using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
revoke all on public.date_ideas from public, anon, authenticated;
grant select, insert, update, delete on public.date_ideas to authenticated;

-- ── Realtime: sincroniza os dois parceiros (a RLS continua valendo nos eventos) ──
do $$
declare t text;
begin
  foreach t in array array['itens_compra', 'pantry_items', 'couple_events', 'chore_schedules'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end
$$;

notify pgrst, 'reload schema';

commit;
