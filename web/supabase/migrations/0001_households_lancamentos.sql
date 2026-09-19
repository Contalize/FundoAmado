-- ═══════════════════════════════════════════════════════════════
-- Fase 2 — households (multi-tenant) + categorias/formas_pagamento
-- + lancamentos. Cole este arquivo inteiro no SQL Editor do painel
-- do Supabase (Database → SQL Editor → New query → Run).
-- ═══════════════════════════════════════════════════════════════

-- ── profiles ──────────────────────────────────────────────────────
-- Um por usuário do Supabase Auth. Guarda o nome de exibição, pra
-- não hard-codear "Afonso"/"Mariana" em lugar nenhum do app.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles: self select" on public.profiles
  for select using (id = auth.uid());
create policy "profiles: self insert" on public.profiles
  for insert with check (id = auth.uid());
create policy "profiles: self update" on public.profiles
  for update using (id = auth.uid());

-- ── households ────────────────────────────────────────────────────
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- referencia profiles (não auth.users direto) pra permitir o join
  -- household_members → profiles nas consultas via PostgREST.
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  unique (household_id, user_id)
);
create index household_members_user_id_idx on public.household_members (user_id);

alter table public.households enable row level security;
alter table public.household_members enable row level security;

-- Função auxiliar (security definer) pra evitar policy recursiva
-- em household_members referenciando a si mesma.
create or replace function public.is_household_member(target_household_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from household_members
    where household_id = target_household_id
      and user_id = auth.uid()
  );
$$;

create policy "households: member select" on public.households
  for select using (is_household_member(id));
create policy "household_members: member select" on public.household_members
  for select using (is_household_member(household_id));

-- Sem policy de insert/update/delete em households/household_members:
-- essas tabelas só são escritas pelas funções create_household/
-- accept_invite abaixo (security definer, rodam com privilégio próprio).

-- ── household_invites ────────────────────────────────────────────
create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  code text not null unique,
  created_by uuid not null references auth.users (id),
  expires_at timestamptz not null default (now() + interval '7 days'),
  used_by uuid references auth.users (id),
  used_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.household_invites enable row level security;

create policy "household_invites: member select" on public.household_invites
  for select using (is_household_member(household_id));
-- Sem policy pública de leitura por código: a validação do código
-- acontece dentro de accept_invite (security definer), não direto
-- pela API, pra não expor os convites de todo mundo.

-- ── categorias ────────────────────────────────────────────────────
create table public.categorias (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  nome text not null,
  nivel1 text not null,
  nivel2 text not null,
  created_at timestamptz not null default now(),
  unique (household_id, nome)
);
alter table public.categorias enable row level security;
create policy "categorias: household crud" on public.categorias
  for all using (is_household_member(household_id))
  with check (is_household_member(household_id));

-- ── formas_pagamento ─────────────────────────────────────────────
create table public.formas_pagamento (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  nome text not null,
  created_at timestamptz not null default now(),
  unique (household_id, nome)
);
alter table public.formas_pagamento enable row level security;
create policy "formas_pagamento: household crud" on public.formas_pagamento
  for all using (is_household_member(household_id))
  with check (is_household_member(household_id));

-- ── lancamentos ───────────────────────────────────────────────────
create table public.lancamentos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  data date not null,
  descricao text not null,
  categoria_id uuid not null references public.categorias (id),
  forma_pagamento_id uuid not null references public.formas_pagamento (id),
  tipo text not null check (tipo in ('Despesa', 'Receita')),
  -- 'member': o valor todo é de um membro específico (resp_member_id, split_pct nulo).
  -- 'casal': dividido entre os membros por split_pct (% do 1º membro do household).
  resp_type text not null check (resp_type in ('member', 'casal')),
  resp_member_id uuid references public.household_members (id),
  split_pct numeric(5, 2),
  valor numeric(12, 2) not null check (valor > 0),
  conta text,
  obs text,
  fornecedor text,
  data_pagamento date,
  status_pagamento text not null default 'Pago' check (status_pagamento in ('Pago', 'A Pagar')),
  -- liga as parcelas de uma mesma compra parcelada
  parcela_grupo_id uuid,
  parcela_num int,
  parcela_total int,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (resp_type = 'member' and resp_member_id is not null and split_pct is null)
    or
    (resp_type = 'casal' and resp_member_id is null and split_pct is not null)
  )
);
create index lancamentos_household_periodo_idx on public.lancamentos (household_id, data desc);
create index lancamentos_household_categoria_idx on public.lancamentos (household_id, categoria_id);

alter table public.lancamentos enable row level security;
create policy "lancamentos: household crud" on public.lancamentos
  for all using (is_household_member(household_id))
  with check (is_household_member(household_id));

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger lancamentos_set_updated_at
  before update on public.lancamentos
  for each row execute function public.set_updated_at();

-- ── create_household: cria a household, torna o usuário atual o
-- dono, e semeia categorias/formas de pagamento padrão ────────────
create or replace function public.create_household(household_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_household_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado.';
  end if;

  insert into households (name) values (household_name)
    returning id into new_household_id;

  insert into household_members (household_id, user_id, role)
    values (new_household_id, auth.uid(), 'owner');

  insert into formas_pagamento (household_id, nome) values
    (new_household_id, 'Pix'),
    (new_household_id, 'Débito'),
    (new_household_id, 'Crédito'),
    (new_household_id, 'Dinheiro'),
    (new_household_id, 'Boleto'),
    (new_household_id, 'Débito Automático');

  insert into categorias (household_id, nome, nivel1, nivel2) values
    (new_household_id, 'Moradia - Financiamento', 'Despesa Fixa', 'Moradia'),
    (new_household_id, 'Moradia - Condomínio', 'Despesa Fixa', 'Moradia'),
    (new_household_id, 'Moradia - IPTU', 'Despesa Fixa', 'Moradia'),
    (new_household_id, 'Moradia - Luz', 'Despesa Fixa', 'Moradia'),
    (new_household_id, 'Moradia - Água', 'Despesa Fixa', 'Moradia'),
    (new_household_id, 'Moradia - Gás', 'Despesa Fixa', 'Moradia'),
    (new_household_id, 'Moradia - Internet/TV', 'Despesa Fixa', 'Moradia'),
    (new_household_id, 'Moradia - Manutenção', 'Despesa Variável', 'Moradia'),
    (new_household_id, 'Educação', 'Despesa Fixa', 'Educação'),
    (new_household_id, 'Saúde - Plano de Saúde', 'Despesa Fixa', 'Saúde'),
    (new_household_id, 'Assinaturas/Streaming', 'Despesa Fixa', 'Digital'),
    (new_household_id, 'Alimentação - Supermercado', 'Despesa Variável', 'Alimentação'),
    (new_household_id, 'Alimentação - Restaurante', 'Despesa Variável', 'Alimentação'),
    (new_household_id, 'Alimentação - Delivery', 'Despesa Variável', 'Alimentação'),
    (new_household_id, 'Transporte - Combustível', 'Despesa Variável', 'Transporte'),
    (new_household_id, 'Transporte - Estacionamento', 'Despesa Variável', 'Transporte'),
    (new_household_id, 'Transporte - Aplicativo', 'Despesa Variável', 'Transporte'),
    (new_household_id, 'Saúde - Farmácia', 'Despesa Variável', 'Saúde'),
    (new_household_id, 'Saúde - Consultas/Exames', 'Despesa Variável', 'Saúde'),
    (new_household_id, 'Lazer - Entretenimento', 'Despesa Variável', 'Lazer'),
    (new_household_id, 'Lazer - Viagens/Passeios', 'Despesa Variável', 'Lazer'),
    (new_household_id, 'Vestuário', 'Despesa Variável', 'Pessoal'),
    (new_household_id, 'Cuidados Pessoais', 'Despesa Variável', 'Pessoal'),
    (new_household_id, 'Pets', 'Despesa Variável', 'Pessoal'),
    (new_household_id, 'Outros', 'Despesa Variável', 'Geral'),
    (new_household_id, 'Poupança/Reserva', 'Investimento', 'Poupança'),
    (new_household_id, 'Investimento - CDB/RDB', 'Investimento', 'Renda Fixa'),
    (new_household_id, 'Investimento - FII/Ações', 'Investimento', 'Renda Variável'),
    (new_household_id, 'Receita - Salário', 'Receita', 'Salário'),
    (new_household_id, 'Receita - Extra', 'Receita', 'Complementar');

  return new_household_id;
end;
$$;

-- ── create_invite: gera um código pra convidar alguém pra household
create or replace function public.create_invite(target_household_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  new_code text;
begin
  if not is_household_member(target_household_id) then
    raise exception 'Sem permissão para convidar nesta família.';
  end if;

  new_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));

  insert into household_invites (household_id, code, created_by)
    values (target_household_id, new_code, auth.uid());

  return new_code;
end;
$$;

-- ── accept_invite: usa o código pra entrar na household de outra pessoa
create or replace function public.accept_invite(invite_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  inv record;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado.';
  end if;

  select * into inv from household_invites
    where code = upper(trim(invite_code))
      and used_at is null
      and expires_at > now()
    limit 1;

  if inv is null then
    raise exception 'Convite inválido ou expirado.';
  end if;

  insert into household_members (household_id, user_id, role)
    values (inv.household_id, auth.uid(), 'member')
    on conflict (household_id, user_id) do nothing;

  update household_invites set used_by = auth.uid(), used_at = now() where id = inv.id;

  return inv.household_id;
end;
$$;

grant execute on function public.create_household(text) to authenticated;
grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
