-- ═══════════════════════════════════════════════════════════════
-- Pets: ficha de cada animal e os cuidados com data (VISAO_PRODUTO §3.12, PT1 e PT2; decisão de 14/11/2026).
-- Exige a 0001 (households, is_household_member) e a 0017 (exigir_autor). Independe das demais.
-- Numa transação. Tudo aditivo.
--
--  • pets: nome, espécie, nascimento (a idade é calculada no app) e peso. Sempre da família: não há pet "só meu".
--  • pet_cuidados: uma linha por cuidado (vacina, vermífugo, antipulgas, banho e tosa, consulta). Guarda a última
--    vez (feito_em), a próxima (proximo_em) e de quantos em quantos dias repete. O app não receita: o intervalo é
--    o que a pessoa informar. Não há histórico de doses: "feito hoje" move as duas datas.
--  • Sem gatilho de auditoria: o histórico de alterações é dos registros de dinheiro. O gasto do pet continua
--    sendo lançamento comum, na categoria "Pets" que toda família já tem (0001).
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regprocedure('public.is_household_member(uuid)') is null
     or to_regprocedure('public.exigir_autor()') is null then
    raise exception 'A 0029 exige as migrations 0001 e 0017 aplicadas antes.';
  end if;
end
$$;

-- ── pets ─────────────────────────────────────────────────────────
create table public.pets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  nome text not null check (btrim(nome) <> '' and char_length(nome) <= 40),
  especie text not null check (especie in ('cao', 'gato', 'outro')),
  nascido_em date check (nascido_em is null or nascido_em between date '1980-01-01' and date '2100-12-31'),
  peso_kg numeric(5, 2) check (peso_kg is null or (peso_kg > 0 and peso_kg < 200)),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  unique (id, household_id)
);
create index pets_household_idx on public.pets (household_id);

alter table public.pets enable row level security;
create policy "pets: família" on public.pets
  for all
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

-- Privilégio mínimo: id, família, autor e data de criação não mudam pela API.
revoke all on public.pets from public, anon, authenticated;
grant select, insert, delete on public.pets to authenticated;
grant update (nome, especie, nascido_em, peso_kg) on public.pets to authenticated;

create trigger exigir_autor before insert or update of created_by on public.pets
  for each row execute function public.exigir_autor();

-- ── pet_cuidados ─────────────────────────────────────────────────
create table public.pet_cuidados (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  pet_id uuid not null,
  tipo text not null check (tipo in ('vacina', 'vermifugo', 'antipulgas', 'banho_tosa', 'consulta', 'outro')),
  nome text not null check (btrim(nome) <> '' and char_length(nome) <= 60),
  feito_em date check (feito_em is null or feito_em between date '1980-01-01' and date '2100-12-31'),
  proximo_em date check (proximo_em is null or proximo_em between date '1980-01-01' and date '2100-12-31'),
  intervalo_dias smallint check (intervalo_dias is null or intervalo_dias between 1 and 1100),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  -- Chave composta: o cuidado só aponta para pet da MESMA família (a policy sozinha não confere o pet_id).
  foreign key (pet_id, household_id) references public.pets (id, household_id) on delete cascade,
  check (feito_em is not null or proximo_em is not null)
);
create index pet_cuidados_pet_idx on public.pet_cuidados (pet_id);
-- O Início e a tela leem "o que vence em breve" por família.
create index pet_cuidados_proximo_idx on public.pet_cuidados (household_id, proximo_em);

alter table public.pet_cuidados enable row level security;
create policy "pet_cuidados: família" on public.pet_cuidados
  for all
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));

revoke all on public.pet_cuidados from public, anon, authenticated;
grant select, insert, delete on public.pet_cuidados to authenticated;
-- Só o que o "feito hoje" grava. Nome, tipo e intervalo não se editam: exclui-se o cuidado e cria-se outro.
grant update (feito_em, proximo_em) on public.pet_cuidados to authenticated;

create trigger exigir_autor before insert or update of created_by on public.pet_cuidados
  for each row execute function public.exigir_autor();

commit;
