-- ═══════════════════════════════════════════════════════════════
-- Fase 3 — Planejamento: orçamento por categoria, compromissos
-- recorrentes e provisões. Rode depois da 0001, no SQL Editor do
-- Supabase (Database → SQL Editor → New query → Run).
-- Centro de custo/projeto entra na Fase 4 e não existe aqui ainda.
-- ═══════════════════════════════════════════════════════════════

-- ── orcamentos: valor mensal orçado por categoria (igual à aba
-- ORCAMENTO do Sheets: um valor por categoria, vale pra todo mês) ──
create table public.orcamentos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  categoria_id uuid not null references public.categorias (id) on delete cascade,
  valor numeric(12, 2) not null check (valor > 0),
  unique (household_id, categoria_id)
);
alter table public.orcamentos enable row level security;
create policy "orcamentos: household crud" on public.orcamentos
  for all using (is_household_member(household_id))
  with check (is_household_member(household_id));

-- ── recorrentes: compromissos fixos mensais ───────────────────────
create table public.recorrentes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  descricao text not null,
  categoria_id uuid not null references public.categorias (id),
  forma_pagamento_id uuid not null references public.formas_pagamento (id),
  valor numeric(12, 2) not null check (valor > 0),
  dia_vencimento int not null check (dia_vencimento between 1 and 31),
  -- mesma regra de responsável dos lançamentos
  resp_type text not null check (resp_type in ('member', 'casal')),
  resp_member_id uuid references public.household_members (id),
  split_pct numeric(5, 2),
  conta text,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  check (
    (resp_type = 'member' and resp_member_id is not null and split_pct is null)
    or
    (resp_type = 'casal' and resp_member_id is null and split_pct is not null)
  )
);
alter table public.recorrentes enable row level security;
create policy "recorrentes: household crud" on public.recorrentes
  for all using (is_household_member(household_id))
  with check (is_household_member(household_id));

-- Liga o lançamento gerado ao recorrente (substitui o "🔄:ID" que o
-- Sheets gravava na observação) e impede lançar duas vezes no mesmo dia.
alter table public.lancamentos
  add column recorrente_id uuid references public.recorrentes (id) on delete set null;
create unique index lancamentos_recorrente_data_idx
  on public.lancamentos (recorrente_id, data) where recorrente_id is not null;

-- ── provisoes: gastos previstos (ainda não lançados) ──────────────
create table public.provisoes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  descricao text not null,
  valor numeric(12, 2) not null check (valor > 0),
  data_prevista date not null,
  categoria_id uuid references public.categorias (id),
  resp_type text not null check (resp_type in ('member', 'casal')),
  resp_member_id uuid references public.household_members (id),
  split_pct numeric(5, 2),
  status text not null default 'Pendente' check (status in ('Pendente', 'Pago')),
  obs text,
  created_at timestamptz not null default now(),
  check (
    (resp_type = 'member' and resp_member_id is not null and split_pct is null)
    or
    (resp_type = 'casal' and resp_member_id is null and split_pct is not null)
  )
);
create index provisoes_household_data_idx on public.provisoes (household_id, data_prevista);
alter table public.provisoes enable row level security;
create policy "provisoes: household crud" on public.provisoes
  for all using (is_household_member(household_id))
  with check (is_household_member(household_id));
