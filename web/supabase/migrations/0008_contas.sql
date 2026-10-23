-- ═══════════════════════════════════════════════════════════════
-- Contas e saldos — carteira, conta corrente, poupança, investimento; lançamentos ligados a uma
-- conta; transferências entre contas. Rode depois da 0001–0007. Numa transação. Tudo aditivo.
--
-- Privacidade (mesma regra de projetos/metas/tarefas: can_see_resp da 0003):
--  • conta do CASAL: os dois veem; só recebe lançamento do casal (assim o saldo é o mesmo para os dois);
--  • conta INDIVIDUAL: só o dono vê e usa; um lançamento do casal pode sair dela (o dono pagou).
-- O saldo é calculado em função security definer porque a conta do casal precisa somar também
-- transferências que um dos dois não enxerga (ex.: do casal para a conta pessoal do outro).
-- ═══════════════════════════════════════════════════════════════

begin;

-- Contrato com a 0003 e a 0004: se faltarem, aborta sem aplicar nada (sem elas a privacidade da conta
-- não existiria e a migração passaria "com sucesso").
do $$
begin
  if to_regprocedure('public.can_see_resp(uuid,text,uuid)') is null
     or to_regprocedure('public.projetos_guard_escopo()') is null then
    raise exception 'A 0008 exige a 0003 (can_see_resp) e a 0004 (projetos_guard_escopo). Aplique-as antes.';
  end if;
end
$$;

-- ── contas ───────────────────────────────────────────────────────
create table public.contas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  nome text not null check (char_length(nome) between 1 and 60),
  tipo text not null check (tipo in ('corrente', 'poupanca', 'carteira', 'investimento')),
  saldo_inicial numeric(12, 2) not null default 0,
  arquivada boolean not null default false,
  resp_type text not null check (resp_type in ('member', 'casal')),
  resp_member_id uuid references public.household_members (id),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  unique (id, household_id), -- alvo da FK composta de transferencias
  check (
    (resp_type = 'member' and resp_member_id is not null)
    or (resp_type = 'casal' and resp_member_id is null)
  )
);
-- Nome único dentro de cada espaço: o das contas do casal e o das contas de cada pessoa. Um índice só
-- por família faria o "Nubank" de um recusar o "Nubank" do outro e revelaria o nome de uma conta privada.
create unique index contas_nome_casal_ux on public.contas (household_id, nome) where resp_type = 'casal';
create unique index contas_nome_membro_ux on public.contas (household_id, resp_member_id, nome) where resp_type = 'member';
alter table public.contas enable row level security;
create policy "contas: casal ou dono" on public.contas
  for all
  using (public.can_see_resp(household_id, resp_type, resp_member_id))
  with check (public.can_see_resp(household_id, resp_type, resp_member_id));

-- Escopo imutável (o mesmo guard de projetos/metas): trocar "casal" por "só meu" faria o outro perder a
-- conta e os saldos divergirem. Recria-se a conta.
drop trigger if exists contas_guard_escopo on public.contas;
create trigger contas_guard_escopo
  before update of household_id, resp_type, resp_member_id on public.contas
  for each row
  when (new.household_id is distinct from old.household_id
     or new.resp_type is distinct from old.resp_type
     or new.resp_member_id is distinct from old.resp_member_id)
  execute function public.projetos_guard_escopo();

-- ── lancamentos.conta_id ─────────────────────────────────────────
-- Sem "on delete": apagar uma conta que tem lançamento é recusado pelo banco (arquive em vez de apagar).
-- NO ACTION (e não RESTRICT) para a exclusão da família em cascata continuar funcionando.
alter table public.lancamentos
  add column conta_id uuid references public.contas (id);
create index lancamentos_conta_idx on public.lancamentos (conta_id) where conta_id is not null;

-- INVOKER: o select em contas passa pelo RLS de quem grava (conta do outro = "não existe").
create or replace function public.lancamentos_guard_conta()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  c record;
begin
  if new.conta_id is null then
    return new;
  end if;

  -- O UPDATE do app sempre manda resp_type/resp_member_id, o que dispara este trigger mesmo sem mudar
  -- nada. Sem este atalho, quem não enxerga a conta (a pessoal do outro) não conseguiria editar o
  -- lançamento do casal pago com ela. É seguro: o estado anterior já foi validado, created_by e o
  -- escopo da conta são imutáveis.
  if tg_op = 'UPDATE'
     and new.conta_id is not distinct from old.conta_id
     and new.resp_type = old.resp_type
     and new.resp_member_id is not distinct from old.resp_member_id
     and new.household_id = old.household_id then
    return new;
  end if;

  select resp_type, resp_member_id, household_id into c
    from public.contas where id = new.conta_id;
  if not found or c.household_id <> new.household_id then
    raise exception 'Conta inválida.';
  end if;

  if c.resp_type = 'casal' then
    if new.resp_type <> 'casal' then
      raise exception 'Uma conta do casal só recebe lançamentos do casal.';
    end if;
  elsif new.resp_type = 'member' then
    if new.resp_member_id is distinct from c.resp_member_id then
      raise exception 'Esta conta é de outra pessoa.';
    end if;
  -- Lançamento do casal numa conta pessoal: quem grava tem que ser o dono da conta. Como o RLS só
  -- mostra a conta ao dono, quem chega aqui já é ele; sem login (service role), vale o autor.
  elsif not exists (
    select 1 from public.household_members m
     where m.id = c.resp_member_id and m.user_id = coalesce(auth.uid(), new.created_by)
  ) then
    raise exception 'Esta conta é de outra pessoa.';
  end if;

  return new;
end;
$$;

drop trigger if exists lancamentos_guard_conta on public.lancamentos;
create trigger lancamentos_guard_conta
  before insert or update of conta_id, resp_type, resp_member_id, household_id
  on public.lancamentos
  for each row execute function public.lancamentos_guard_conta();

-- ── transferencias ───────────────────────────────────────────────
create table public.transferencias (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  data date not null check (data between date '2000-01-01' and date '2100-12-31'),
  descricao text not null default 'Transferência' check (char_length(descricao) <= 120),
  valor numeric(12, 2) not null check (valor > 0),
  conta_origem uuid not null,
  conta_destino uuid not null,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  check (conta_origem <> conta_destino),
  -- as duas contas são da mesma família da transferência; apagar conta com transferência é recusado
  foreign key (conta_origem, household_id) references public.contas (id, household_id),
  foreign key (conta_destino, household_id) references public.contas (id, household_id)
);
create index transferencias_household_data_idx on public.transferencias (household_id, data);
alter table public.transferencias enable row level security;
-- Só quem enxerga AS DUAS contas mexe na transferência (o select em contas passa pelo RLS).
create policy "transferencias: contas visiveis" on public.transferencias
  for all
  using (
    exists (select 1 from public.contas c where c.id = conta_origem)
    and exists (select 1 from public.contas c where c.id = conta_destino)
  )
  with check (
    exists (select 1 from public.contas c where c.id = conta_origem)
    and exists (select 1 from public.contas c where c.id = conta_destino)
  );

-- ── saldo ────────────────────────────────────────────────────────
-- saldo = saldo inicial + receitas pagas − despesas pagas (lançamentos da conta) + transferências
-- recebidas − enviadas. Só devolve as contas que o usuário enxerga.
create or replace function public.contas_com_saldo()
returns table (conta_id uuid, saldo numeric)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  return query
  select c.id,
         c.saldo_inicial
         + coalesce((select sum(case when l.tipo = 'Receita' then l.valor else -l.valor end)
                       from public.lancamentos l
                      where l.conta_id = c.id and l.status_pagamento = 'Pago'), 0)
         + coalesce((select sum(t.valor) from public.transferencias t where t.conta_destino = c.id), 0)
         - coalesce((select sum(t.valor) from public.transferencias t where t.conta_origem = c.id), 0)
    from public.contas c
   where public.can_see_resp(c.household_id, c.resp_type, c.resp_member_id);
end;
$$;

revoke execute on function public.contas_com_saldo() from public, anon;
grant execute on function public.contas_com_saldo() to authenticated;

-- "O banco mostra R$ X": acerta o saldo inicial para o saldo calculado passar a ser p_saldo, numa instrução
-- só (sem janela entre ler o saldo e gravar, onde um pagamento no meio seria desfeito em silêncio).
-- INVOKER: o update passa pelo RLS de contas; conta que o usuário não enxerga "não existe".
create or replace function public.ajustar_saldo_conta(p_conta uuid, p_saldo numeric)
returns void
language plpgsql
set search_path = public
as $$
begin
  update public.contas c
     set saldo_inicial = round(c.saldo_inicial + p_saldo - s.saldo, 2)
    from public.contas_com_saldo() s
   where c.id = p_conta and s.conta_id = c.id;
  if not found then
    raise exception 'Conta não encontrada.';
  end if;
end;
$$;

revoke execute on function public.ajustar_saldo_conta(uuid, numeric) from public, anon;
grant execute on function public.ajustar_saldo_conta(uuid, numeric) to authenticated;

-- Aproveita para fechar o que os avisos de segurança do Supabase ainda apontavam desde a 0001:
-- visitante sem login não precisa chamar estas duas (dentro das policies elas rodam como o usuário).
revoke execute on function public.create_household(text) from public, anon;
revoke execute on function public.is_household_member(uuid) from public, anon;
-- O revoke de "public" também tira de quem só alcançava pela herança: devolve explicitamente a quem
-- está logado (as policies de quase todas as tabelas chamam is_household_member).
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.is_household_member(uuid) to authenticated;
-- Último aviso de segurança que sobrou da 0001: o gatilho de updated_at sem search_path fixo.
alter function public.set_updated_at() set search_path = public;

commit;
