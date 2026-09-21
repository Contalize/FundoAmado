-- ═══════════════════════════════════════════════════════════════
-- Tarefas — do Casal ou individuais (mesma regra da 0003), com projeto
-- e etapa opcionais. Rode depois da 0001–0004. Numa transação.
-- ═══════════════════════════════════════════════════════════════

begin;

-- Contrato com a 0003 e a 0004. Se algo não bater, aborta sem aplicar nada.
do $$
begin
  if to_regprocedure('public.can_see_resp(uuid,text,uuid)') is null
     or (select count(*) from information_schema.columns
           where table_schema = 'public' and table_name = 'projetos'
             and column_name in ('id', 'household_id', 'resp_type', 'resp_member_id')) <> 4
     or (select count(*) from information_schema.columns
           where table_schema = 'public' and table_name = 'projeto_etapas'
             and column_name in ('id', 'projeto_id')) <> 2 then
    raise exception 'A 0005 exige a 0003 (can_see_resp) e a 0004 (projetos e projeto_etapas). Aplique-as antes.';
  end if;
end
$$;

create table public.tarefas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  titulo text not null,
  descricao text,
  -- ESCOPO (quem vê): mesma regra de can_see_resp (0003). Imutável (trigger).
  resp_type text not null check (resp_type in ('member', 'casal')),
  resp_member_id uuid references public.household_members (id),
  -- ATRIBUIÇÃO (quem faz): só tarefa do Casal; nulo = os dois. Não afeta visibilidade.
  atribuido_a uuid references public.household_members (id) on delete set null,
  projeto_id uuid references public.projetos (id) on delete set null,
  etapa_id uuid references public.projeto_etapas (id) on delete set null,
  prazo date,
  prioridade text not null default 'Média' check (prioridade in ('Baixa', 'Média', 'Alta')),
  status text not null default 'Pendente'
    check (status in ('Pendente', 'Em andamento', 'Aguardando', 'Concluída')),
  aguardando_de text,
  concluida_em timestamptz,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  constraint tarefas_escopo_ck check (
    (resp_type = 'casal' and resp_member_id is null)
    or (resp_type = 'member' and resp_member_id is not null)
  ),
  constraint tarefas_atribuido_ck check (resp_type = 'casal' or atribuido_a is null),
  constraint tarefas_aguardando_ck check (aguardando_de is null or status = 'Aguardando'),
  constraint tarefas_conclusao_ck check ((status = 'Concluída') = (concluida_em is not null)),
  constraint tarefas_tamanhos_ck check (
    char_length(titulo) between 1 and 120
    and (descricao is null or char_length(descricao) <= 1000)
    and (aguardando_de is null or char_length(aguardando_de) <= 120)
  )
);
create index tarefas_household_status_prazo_idx
  on public.tarefas (household_id, status, prazo);

alter table public.tarefas enable row level security;
create policy "tarefas: casal ou dono" on public.tarefas
  for all
  using (public.can_see_resp(household_id, resp_type, resp_member_id))
  with check (public.can_see_resp(household_id, resp_type, resp_member_id));

-- Invoker (sem security definer): os selects em projetos/household_members passam
-- pelo RLS de quem escreve; projeto invisível vira "Projeto inválido".
create or replace function public.tarefas_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  proj record;
begin
  if tg_op = 'UPDATE' then
    if new.resp_type <> old.resp_type
       or new.resp_member_id is distinct from old.resp_member_id then
      raise exception 'O escopo da tarefa (Casal ou individual) não pode ser alterado; exclua e crie de novo.';
    end if;
  end if;

  if new.atribuido_a is not null and not exists (
       select 1 from household_members m
       where m.id = new.atribuido_a and m.household_id = new.household_id) then
    raise exception 'Responsável inválido para esta família.';
  end if;

  if new.projeto_id is not null then
    select p.household_id, p.resp_type, p.resp_member_id into proj
      from projetos p where p.id = new.projeto_id;
    if not found or proj.household_id <> new.household_id then
      raise exception 'Projeto inválido.';
    end if;
    -- projeto Casal aceita tarefa Casal ou individual; individual só do mesmo dono
    if proj.resp_type = 'member'
       and not (new.resp_type = 'member' and new.resp_member_id = proj.resp_member_id) then
      raise exception 'Um projeto individual só aceita tarefas individuais do mesmo dono.';
    end if;
  end if;

  if new.etapa_id is not null and not exists (
       select 1 from projeto_etapas e
       where e.id = new.etapa_id and e.projeto_id = new.projeto_id) then
    raise exception 'A etapa não pertence ao projeto informado.';
  end if;

  return new;
end;
$$;

-- depth = 0: só escrita de usuário. As ações de FK (set null ao apagar projeto/etapa)
-- rodam aninhadas e não podem ser barradas aqui, senão travam o delete do projeto.
drop trigger if exists tarefas_guard on public.tarefas;
create trigger tarefas_guard
  before insert or update of household_id, resp_type, resp_member_id, atribuido_a, projeto_id, etapa_id
  on public.tarefas
  for each row
  when (pg_trigger_depth() = 0)
  execute function public.tarefas_guard();

commit;
