-- ═══════════════════════════════════════════════════════════════
-- Projetos — orçamento, etapas, cotações de fornecedores e metas.
-- Casamento, reforma, imóvel, lua de mel... são só projetos com nomes
-- diferentes. Escopo Casal/individual segue a 0003 (can_see_resp).
-- Rode depois da 0001, 0002 e 0003. Tudo aditivo, numa transação.
-- ═══════════════════════════════════════════════════════════════

begin;

-- ── projetos ─────────────────────────────────────────────────────
create table public.projetos (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 80),
  icone text not null default '📁' check (char_length(icone) between 1 and 16),
  orcamento_total numeric(12, 2) not null default 0 check (orcamento_total >= 0),
  data_limite date,
  status text not null default 'Ativo' check (status in ('Ativo', 'Concluído')),
  -- mesmo escopo da 0003, sem split_pct (projeto não divide valor)
  resp_type text not null check (resp_type in ('member', 'casal')),
  resp_member_id uuid references public.household_members (id),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  unique (id, household_id), -- alvo da FK composta das tabelas-filhas
  check (
    (resp_type = 'member' and resp_member_id is not null)
    or (resp_type = 'casal' and resp_member_id is null)
  )
);
alter table public.projetos enable row level security;
create policy "projetos: casal ou dono" on public.projetos
  for all using (public.can_see_resp(household_id, resp_type, resp_member_id))
  with check (public.can_see_resp(household_id, resp_type, resp_member_id));

-- Escopo imutável: senão um membro muda um projeto Casal para "só dele" e o
-- criador perde o projeto (e os totais dos dois divergem). Recria-se o projeto.
create or replace function public.projetos_guard_escopo()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'O responsável (Casal ou individual) não pode ser alterado; exclua e crie de novo.';
end;
$$;

drop trigger if exists projetos_guard_escopo on public.projetos;
create trigger projetos_guard_escopo
  before update of household_id, resp_type, resp_member_id on public.projetos
  for each row
  when (new.household_id is distinct from old.household_id
     or new.resp_type is distinct from old.resp_type
     or new.resp_member_id is distinct from old.resp_member_id)
  execute function public.projetos_guard_escopo();

-- Guard compartilhado: registro ligado a projeto tem o MESMO escopo dele.
-- Invoker: o select em projetos passa pelo RLS (projeto invisível = "não existe").
create or replace function public.guard_projeto_escopo()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.projeto_id is not null and not exists (
    select 1 from public.projetos p
    where p.id = new.projeto_id
      and p.household_id = new.household_id
      and p.resp_type = new.resp_type
      and p.resp_member_id is not distinct from new.resp_member_id
  ) then
    raise exception 'O projeto precisa ter o mesmo responsável (Casal ou individual) do registro.';
  end if;
  return new;
end;
$$;

-- ── lancamentos.projeto_id ───────────────────────────────────────
alter table public.lancamentos
  add column projeto_id uuid references public.projetos (id) on delete set null;
create index lancamentos_projeto_idx on public.lancamentos (projeto_id) where projeto_id is not null;

drop trigger if exists lancamentos_guard_projeto on public.lancamentos;
create trigger lancamentos_guard_projeto
  before insert or update of projeto_id, resp_type, resp_member_id, household_id
  on public.lancamentos
  for each row execute function public.guard_projeto_escopo();

-- ── metas (valor guardado editado à mão) ─────────────────────────
create table public.metas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  projeto_id uuid references public.projetos (id) on delete set null,
  titulo text not null check (char_length(titulo) between 1 and 80),
  icone text not null default '🎯' check (char_length(icone) between 1 and 16),
  valor_alvo numeric(12, 2) not null check (valor_alvo > 0),
  valor_atual numeric(12, 2) not null default 0 check (valor_atual >= 0),
  data_alvo date,
  resp_type text not null check (resp_type in ('member', 'casal')),
  resp_member_id uuid references public.household_members (id),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  check (
    (resp_type = 'member' and resp_member_id is not null)
    or (resp_type = 'casal' and resp_member_id is null)
  )
);
create index metas_projeto_idx on public.metas (projeto_id) where projeto_id is not null;
alter table public.metas enable row level security;
create policy "metas: casal ou dono" on public.metas
  for all using (public.can_see_resp(household_id, resp_type, resp_member_id))
  with check (public.can_see_resp(household_id, resp_type, resp_member_id));

drop trigger if exists metas_guard_projeto on public.metas;
create trigger metas_guard_projeto
  before insert or update of projeto_id, resp_type, resp_member_id, household_id
  on public.metas
  for each row execute function public.guard_projeto_escopo();

-- Escopo imutável também na meta (mesma função do projeto; ela só levanta o erro).
drop trigger if exists metas_guard_escopo on public.metas;
create trigger metas_guard_escopo
  before update of household_id, resp_type, resp_member_id on public.metas
  for each row
  when (new.household_id is distinct from old.household_id
     or new.resp_type is distinct from old.resp_type
     or new.resp_member_id is distinct from old.resp_member_id)
  execute function public.projetos_guard_escopo();

-- ── projeto_etapas (status derivado do pct_fisico: 0 / 1..99 / 100) ─
-- Herdam a visibilidade do projeto pai: o exists roda com o RLS de projetos.
create table public.projeto_etapas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  projeto_id uuid not null,
  nome text not null check (char_length(nome) between 1 and 80),
  orcado numeric(12, 2) not null default 0 check (orcado >= 0),
  pct_fisico int not null default 0 check (pct_fisico between 0 and 100),
  prazo date,
  created_at timestamptz not null default now(),
  foreign key (projeto_id, household_id)
    references public.projetos (id, household_id) on delete cascade
);
create index projeto_etapas_projeto_idx on public.projeto_etapas (projeto_id);
alter table public.projeto_etapas enable row level security;
create policy "projeto_etapas: via projeto" on public.projeto_etapas
  for all
  using (public.is_household_member(household_id)
    and exists (select 1 from public.projetos p where p.id = projeto_etapas.projeto_id))
  with check (public.is_household_member(household_id)
    and exists (select 1 from public.projetos p where p.id = projeto_etapas.projeto_id));

-- ── projeto_fornecedores (cotações; competem por "item" no projeto) ─
create table public.projeto_fornecedores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  projeto_id uuid not null,
  item text not null check (char_length(item) between 1 and 80),
  fornecedor text not null check (char_length(fornecedor) between 1 and 80),
  valor numeric(12, 2) not null check (valor > 0),
  status text not null default 'Pendente' check (status in ('Pendente', 'Aprovada', 'Recusada')),
  created_at timestamptz not null default now(),
  foreign key (projeto_id, household_id)
    references public.projetos (id, household_id) on delete cascade
);
create index projeto_fornecedores_projeto_idx on public.projeto_fornecedores (projeto_id);
-- guarda contra corrida: só uma cotação aprovada por item
create unique index projeto_fornecedores_uma_aprovada_idx
  on public.projeto_fornecedores (projeto_id, lower(item)) where status = 'Aprovada';
alter table public.projeto_fornecedores enable row level security;
create policy "projeto_fornecedores: via projeto" on public.projeto_fornecedores
  for all
  using (public.is_household_member(household_id)
    and exists (select 1 from public.projetos p where p.id = projeto_fornecedores.projeto_id))
  with check (public.is_household_member(household_id)
    and exists (select 1 from public.projetos p where p.id = projeto_fornecedores.projeto_id));

-- Aprovar cotação: recusa as outras do mesmo item e aprova a escolhida, atômico.
-- SECURITY INVOKER: o RLS continua valendo dentro da função.
create or replace function public.aprovar_fornecedor(p_id uuid, p_household_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  alvo public.projeto_fornecedores%rowtype;
begin
  select * into alvo from public.projeto_fornecedores
   where id = p_id and household_id = p_household_id;
  if not found then
    raise exception 'Cotação não encontrada.';
  end if;

  -- trava as cotações do item numa ordem fixa: duas aprovações simultâneas
  -- se serializam em vez de dar deadlock.
  perform 1 from public.projeto_fornecedores
   where projeto_id = alvo.projeto_id and lower(item) = lower(alvo.item)
   order by id for update;

  update public.projeto_fornecedores set status = 'Recusada'
   where projeto_id = alvo.projeto_id
     and lower(item) = lower(alvo.item)
     and id <> alvo.id
     and status <> 'Recusada';
  update public.projeto_fornecedores set status = 'Aprovada' where id = alvo.id;
end;
$$;

revoke execute on function public.aprovar_fornecedor(uuid, uuid) from public, anon;
grant execute on function public.aprovar_fornecedor(uuid, uuid) to authenticated;

commit;
