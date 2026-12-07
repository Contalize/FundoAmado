-- Conta de onde sai o fixo (débito automático, boleto do mês): sem ela, o lançamento que o fixo gera todo mês fica fora
-- do saldo das contas. O campo de texto `conta` (0002, "Cartão / banco") continua como estava: só se acrescenta a
-- referência à conta de verdade.
-- Rode depois da 0008 (contas) e da 0011 (recorrentes com unique (id, household_id)). Numa transação. Nenhuma linha
-- existente muda (a coluna nasce nula). O código funciona antes e depois dela: antes, o "+" não oferece "repete todo
-- mês" com conta (a action devolve que falta a atualização do banco) e os fixos seguem sem conta.

begin;

do $$
begin
  if to_regclass('public.contas') is null or to_regclass('public.recorrentes') is null then
    raise exception 'A 0035 exige a 0008 (contas) e a 0002 (recorrentes). Aplique as anteriores antes.';
  end if;
end
$$;

alter table public.recorrentes add column if not exists conta_id uuid;

-- FK composta: a conta é da mesma família do fixo. Excluir a conta solta só a conta do fixo (o fixo continua).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'recorrentes_conta_familia_fk') then
    alter table public.recorrentes
      add constraint recorrentes_conta_familia_fk
      foreign key (conta_id, household_id) references public.contas (id, household_id)
      on delete set null (conta_id);
  end if;
end
$$;

-- Regra mais estrita que a do lançamento avulso (lancamentos_guard_conta, 0008): o fixo do casal é lançado todo mês
-- por quem abrir o app primeiro, e uma conta pessoal só aceita lançamento do casal gravado pelo dono dela. Então:
-- fixo do casal só em conta do casal; fixo pessoal só em conta pessoal da mesma pessoa. Conta que o RLS esconde
-- (a pessoal do outro) não é encontrada e cai em "Conta inválida".
create or replace function public.recorrentes_guard_conta()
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

  if new.resp_type = 'casal' and c.resp_type <> 'casal' then
    raise exception 'Fixo da família só sai de conta da família.';
  end if;
  if new.resp_type = 'member'
     and (c.resp_type <> 'member' or c.resp_member_id is distinct from new.resp_member_id) then
    raise exception 'Fixo pessoal só sai de conta pessoal de quem paga.';
  end if;

  return new;
end;
$$;

drop trigger if exists recorrentes_guard_conta on public.recorrentes;
create trigger recorrentes_guard_conta
  before insert or update of conta_id, resp_type, resp_member_id, household_id
  on public.recorrentes
  for each row execute function public.recorrentes_guard_conta();

-- Gatilho não é chamado pela API: ninguém de fora executa a função direto.
revoke execute on function public.recorrentes_guard_conta() from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
