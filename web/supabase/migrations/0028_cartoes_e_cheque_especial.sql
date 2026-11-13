-- ═══════════════════════════════════════════════════════════════
-- Cartões de crédito, faturas e cheque especial (plano em docs/PLANO_C1_CARTOES.md, decisões de 13/11/2026).
-- Exige a 0003 (can_see_resp), 0004 (projetos_guard_escopo), 0008 (contas), 0010 (auditoria) e 0017 (exigir_autor).
-- Independe da 0023–0027. Numa transação. Tudo aditivo.
--
--  • cartoes: nome, dia de fechamento e de vencimento (1–31; mês curto usa o último dia), limite opcional, arquivado.
--    Da família ou de uma pessoa, com a mesma regra das contas (can_see_resp) e escopo imutável.
--  • lancamentos.cartao_id: a compra no cartão. Cartão da família só recebe lançamento da família (senão o outro veria
--    uma fatura com total diferente); cartão pessoal só recebe do dono. A fatura não é tabela: é a soma das compras
--    "A Pagar" do cartão com o mesmo vencimento (data_pagamento), que o app calcula pelo fechamento.
--  • pagar_fatura: marca a fatura inteira como paga, de uma vez, na conta escolhida.
--  • contas.limite_cheque_especial e contas.dias_sem_juros: opcionais, para o aviso do Início.
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regprocedure('public.can_see_resp(uuid,text,uuid)') is null
     or to_regprocedure('public.projetos_guard_escopo()') is null
     or to_regprocedure('public.auditar_alteracao()') is null
     or to_regprocedure('public.exigir_autor()') is null
     or to_regclass('public.contas') is null then
    raise exception 'A 0028 exige as migrations 0003, 0004, 0008, 0010 e 0017 aplicadas antes.';
  end if;
end
$$;

-- ── cartoes ──────────────────────────────────────────────────────
create table public.cartoes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  nome text not null check (btrim(nome) <> '' and char_length(nome) <= 60),
  dia_fechamento smallint not null check (dia_fechamento between 1 and 31),
  dia_vencimento smallint not null check (dia_vencimento between 1 and 31),
  limite numeric(12, 2) check (limite is null or limite > 0),
  arquivado boolean not null default false,
  resp_type text not null check (resp_type in ('member', 'casal')),
  resp_member_id uuid references public.household_members (id),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  unique (id, household_id),
  check (
    (resp_type = 'member' and resp_member_id is not null)
    or (resp_type = 'casal' and resp_member_id is null)
  )
);
-- Nome único em cada espaço, como nas contas: um índice só por família revelaria o nome de um cartão privado.
create unique index cartoes_nome_casal_ux on public.cartoes (household_id, nome) where resp_type = 'casal';
create unique index cartoes_nome_membro_ux on public.cartoes (household_id, resp_member_id, nome) where resp_type = 'member';

alter table public.cartoes enable row level security;
create policy "cartoes: casal ou dono" on public.cartoes
  for all
  using (public.can_see_resp(household_id, resp_type, resp_member_id))
  with check (public.can_see_resp(household_id, resp_type, resp_member_id));

-- Privilégio mínimo: id, família, escopo, autor e data de criação não mudam pela API.
revoke all on public.cartoes from public, anon, authenticated;
grant select, insert, delete on public.cartoes to authenticated;
grant update (nome, dia_fechamento, dia_vencimento, limite, arquivado) on public.cartoes to authenticated;

-- Escopo imutável (o mesmo guard de projetos e contas): defesa extra, já que o UPDATE dessas colunas nem é concedido.
create trigger cartoes_guard_escopo
  before update of household_id, resp_type, resp_member_id on public.cartoes
  for each row
  when (new.household_id is distinct from old.household_id
     or new.resp_type is distinct from old.resp_type
     or new.resp_member_id is distinct from old.resp_member_id)
  execute function public.projetos_guard_escopo();

create trigger exigir_autor before insert or update of created_by on public.cartoes
  for each row execute function public.exigir_autor();

create trigger auditar after insert or update or delete on public.cartoes
  for each row execute function public.auditar_alteracao();
alter table public.cartoes enable always trigger auditar;

-- ── lancamentos.cartao_id ────────────────────────────────────────
-- Sem "on delete": cartão com compra não se apaga (arquiva-se). NO ACTION para a exclusão da família em cascata seguir.
alter table public.lancamentos
  add column cartao_id uuid references public.cartoes (id),
  -- Cartão é só para gasto: uma receita na fatura somaria como gasto e, ao pagar, entraria como dinheiro na conta.
  add constraint lancamentos_cartao_so_despesa check (cartao_id is null or tipo = 'Despesa');
create index lancamentos_cartao_venc_idx on public.lancamentos (cartao_id, data_pagamento) where cartao_id is not null;

-- INVOKER, como lancamentos_guard_conta: o select em cartoes passa pelo RLS de quem grava (cartão do outro = não existe).
create or replace function public.lancamentos_guard_cartao()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  c record;
begin
  -- Tirar a compra de um cartão (ou trocar de cartão) exige enxergar o cartão de antes: quem não vê o cartão pessoal
  -- do outro pode editar a compra da família feita nele, mas não a tira da fatura dele.
  if tg_op = 'UPDATE'
     and old.cartao_id is not null
     and new.cartao_id is distinct from old.cartao_id
     and not exists (select 1 from public.cartoes where id = old.cartao_id) then
    raise exception 'Esta compra está no cartão de outra pessoa: só o dono do cartão a tira dele.';
  end if;

  if new.cartao_id is null then
    return new;
  end if;

  -- O UPDATE do app manda resp_type/resp_member_id sempre: sem este atalho, quem não enxerga o cartão (o pessoal do
  -- outro) não editaria a compra do casal feita nele. Seguro pelo mesmo motivo da conta: o estado anterior já passou
  -- por aqui e o escopo do cartão é imutável.
  if tg_op = 'UPDATE'
     and new.cartao_id is not distinct from old.cartao_id
     and new.resp_type = old.resp_type
     and new.resp_member_id is not distinct from old.resp_member_id
     and new.household_id = old.household_id then
    return new;
  end if;

  select resp_type, resp_member_id, household_id into c
    from public.cartoes where id = new.cartao_id;
  if not found or c.household_id <> new.household_id then
    raise exception 'Cartão inválido.';
  end if;

  if c.resp_type = 'casal' then
    if new.resp_type <> 'casal' then
      raise exception 'Um cartão da família só recebe lançamentos da família.';
    end if;
  elsif new.resp_type = 'member' then
    if new.resp_member_id is distinct from c.resp_member_id then
      raise exception 'Este cartão é de outra pessoa.';
    end if;
  -- Compra do casal num cartão pessoal: quem grava tem de ser o dono do cartão.
  elsif not exists (
    select 1 from public.household_members m
     where m.id = c.resp_member_id and m.user_id = coalesce((select auth.uid()), new.created_by)
  ) then
    raise exception 'Este cartão é de outra pessoa.';
  end if;

  return new;
end;
$$;

-- Função de gatilho: ninguém a chama direto (item 4 da 0016).
revoke execute on function public.lancamentos_guard_cartao() from public, anon, authenticated;

create trigger lancamentos_guard_cartao
  before insert or update of cartao_id, resp_type, resp_member_id, household_id
  on public.lancamentos
  for each row execute function public.lancamentos_guard_cartao();

-- ── pagar_fatura ─────────────────────────────────────────────────
-- Paga, numa instrução só, todas as compras "A Pagar" do cartão com esse vencimento: status Pago, pago hoje (horário
-- de Brasília) e na conta escolhida (null = só marca como paga). O saldo da conta desce sozinho, porque já soma os
-- lançamentos pagos dela. INVOKER: cartão, conta e compras passam pelo RLS de quem paga, e a conta escolhida passa
-- pelo lancamentos_guard_conta (conta da família não recebe compra pessoal). Devolve quantas compras foram pagas.
-- Quem paga a fatura vira o pagador dos gastos da família dela (pago_por), a mesma regra de "Marcar pago": é o dinheiro
-- de quem paga a fatura que sai, e é isso que a Divisão da casa conta.
create or replace function public.pagar_fatura(p_cartao uuid, p_vencimento date, p_conta uuid)
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  n integer;
  v_membro uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Sessão inválida.';
  end if;
  select m.id into v_membro
    from public.cartoes c
    join public.household_members m on m.household_id = c.household_id and m.user_id = (select auth.uid())
   where c.id = p_cartao;
  if v_membro is null then
    raise exception 'Cartão não encontrado.';
  end if;
  if p_conta is not null and not exists (select 1 from public.contas where id = p_conta) then
    raise exception 'Conta não encontrada.';
  end if;

  update public.lancamentos
     set status_pagamento = 'Pago',
         data_pagamento = (now() at time zone 'America/Sao_Paulo')::date,
         conta_id = p_conta,
         pago_por = case when resp_type = 'casal' then v_membro else pago_por end
   where cartao_id = p_cartao
     and data_pagamento = p_vencimento
     and status_pagamento = 'A Pagar';
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'Essa fatura não tem nada a pagar.';
  end if;
  return n;
end;
$$;

revoke execute on function public.pagar_fatura(uuid, date, uuid) from public, anon;
grant execute on function public.pagar_fatura(uuid, date, uuid) to authenticated;

-- ── cheque especial ──────────────────────────────────────────────
alter table public.contas
  add column limite_cheque_especial numeric(12, 2) check (limite_cheque_especial is null or limite_cheque_especial > 0),
  add column dias_sem_juros smallint check (dias_sem_juros is null or dias_sem_juros between 0 and 31);

commit;
