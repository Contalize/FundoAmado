-- ═══════════════════════════════════════════════════════════════
-- Receitas fixas (salário e outras entradas que se repetem todo mês). Rode depois da 0001–0030. Numa transação.
-- Tudo aditivo: o app funciona antes dela (a seção "Receitas fixas" avisa que falta a migração e o lançamento
-- automático não roda).
--
-- Por que uma tabela própria e não `tipo` em `recorrentes`: o fixo de despesa exige forma de pagamento, pagador,
-- débito automático e histórico de valor variável; nada disso serve a um salário, e todo lugar que lê `recorrentes`
-- (Início, Divisão, Orçamento, lançamento automático) passaria a precisar filtrar para não contar salário como gasto.
--
-- Privacidade: a receita fixa é SEMPRE individual (de quem a cadastrou). O parceiro nem enxerga o salário do outro pelo
-- cadastro; o lançamento gerado nasce individual (resp_type 'member') e segue a regra de sempre (can_see_resp da 0003).
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regprocedure('public.can_see_resp(uuid,text,uuid)') is null then
    raise exception 'A 0031 exige a 0003 (can_see_resp). Aplique-a antes.';
  end if;
  -- Alvos das chaves estrangeiras compostas abaixo (0017: categorias e formas; 0020: membros).
  if not exists (select 1 from pg_constraint where conname = 'categorias_id_household_uk')
     or not exists (select 1 from pg_constraint where conname = 'formas_pagamento_id_household_uk')
     or not exists (select 1 from pg_constraint where conname = 'household_members_id_household_uk') then
    raise exception 'A 0031 exige a 0017 e a 0020 (unique (id, household_id) em categorias, formas e membros). Aplique-as antes.';
  end if;
end
$$;

create table public.receitas_fixas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid not null,
  descricao text not null check (char_length(descricao) between 1 and 200),
  valor numeric(12, 2) not null check (valor > 0),
  dia_recebimento int not null check (dia_recebimento between 1 and 31),
  categoria_id uuid not null,
  forma_pagamento_id uuid not null,
  ativo boolean not null default true,
  -- Último mês ("AAAA-MM") em que o app lançou esta receita. É o que impede lançar de novo uma receita que a pessoa
  -- excluiu do mês (sem isso ela voltaria a cada abertura do app).
  ultima_competencia text check (ultima_competencia is null or ultima_competencia ~ '^\d{4}-\d{2}$'),
  created_at timestamptz not null default now(),
  unique (id, household_id), -- alvo da FK composta de lancamentos
  -- Chaves compostas (como na 0017): categoria, forma e membro têm que ser DA MESMA família; o banco recusa o uuid de outra.
  constraint receitas_fixas_categoria_familia_fk
    foreign key (categoria_id, household_id) references public.categorias (id, household_id),
  constraint receitas_fixas_forma_familia_fk
    foreign key (forma_pagamento_id, household_id) references public.formas_pagamento (id, household_id),
  constraint receitas_fixas_membro_familia_fk
    foreign key (member_id, household_id) references public.household_members (id, household_id) on delete cascade
);
create index receitas_fixas_household_idx on public.receitas_fixas (household_id);

alter table public.receitas_fixas enable row level security;
-- Só o dono vê e mexe: o responsável é sempre o próprio membro (resp 'member').
create policy "receitas_fixas: so o dono" on public.receitas_fixas
  for all
  using (public.can_see_resp(household_id, 'member', member_id))
  with check (public.can_see_resp(household_id, 'member', member_id));

-- Privilégio mínimo (como na 0029): a família, o dono e a data de criação não mudam pela API.
revoke all on public.receitas_fixas from public, anon, authenticated;
grant select, insert, delete on public.receitas_fixas to authenticated;
grant update (descricao, valor, dia_recebimento, categoria_id, forma_pagamento_id, ativo, ultima_competencia)
  on public.receitas_fixas to authenticated;

-- Liga o lançamento gerado à receita fixa e impede lançar duas vezes no mesmo dia (mesmo desenho de recorrente_id da 0017:
-- chave composta, então ninguém aponta para a receita fixa de outra família; apagar a receita só solta o vínculo).
alter table public.lancamentos add column receita_fixa_id uuid;
alter table public.lancamentos
  add constraint lancamentos_receita_fixa_familia_fk
    foreign key (receita_fixa_id, household_id) references public.receitas_fixas (id, household_id)
    on delete set null (receita_fixa_id);
create unique index lancamentos_receita_fixa_data_idx
  on public.lancamentos (receita_fixa_id, data) where receita_fixa_id is not null;

-- Autoteste: a tabela tem RLS ligado e uma só policy, e a coluna nova existe.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.receitas_fixas'::regclass) then
    raise exception 'receitas_fixas ficou sem RLS.';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'receitas_fixas') <> 1 then
    raise exception 'receitas_fixas deveria ter exatamente 1 policy.';
  end if;
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'lancamentos' and column_name = 'receita_fixa_id'
  ) then
    raise exception 'lancamentos.receita_fixa_id não foi criada.';
  end if;
end
$$;

commit;
