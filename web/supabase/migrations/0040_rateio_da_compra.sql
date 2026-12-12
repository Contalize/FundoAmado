-- ═══════════════════════════════════════════════════════════════
-- Rateio de uma compra: lançamento → pessoa → quanto é dela e quanto ela pagou.
-- Exige a 0037 (itens_compra.lancamento_id, unique em lancamentos) e a 0039. Numa transação. Só aditiva.
--
--  • É REGISTRO para o acerto futuro: não muda saldo, orçamento nem a Divisão da casa (0020), que continuam por
--    split_pct e pago_por.
--  • membro_id nulo = pessoa de fora (sem conta). `nome` é a foto do nome no dia; membro que sai da família fica com
--    o nome.
--  • Visibilidade: a do gasto E a da lista no momento da divisão (lista_criada_por + visivel_para, cópia de
--    compartilhada_com). Sem isso, o gasto "casal" de uma lista restrita mostraria os nomes à família toda. A cópia
--    não depende da lista continuar existindo.
--  • Escrita só pela função dividir_compra: ela troca o conjunto inteiro (repetir não duplica) e exige que as partes
--    e os pagamentos somem exatamente o valor do gasto.
--  • Sem gatilho de auditoria de propósito: a auditoria não sabe esconder lista restrita (0010).
-- ═══════════════════════════════════════════════════════════════

begin;

do $$
begin
  if to_regclass('public.lista_participantes') is null
     or not exists (select 1 from pg_constraint where conname = 'lancamentos_id_household_uk') then
    raise exception 'A 0040 exige as migrations 0037 e 0039 aplicadas antes.';
  end if;
end
$$;

create table public.lancamento_rateios (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null,
  lancamento_id uuid not null,
  membro_id uuid,
  nome text not null check (char_length(nome) between 1 and 40),
  devido numeric(12, 2) not null check (devido >= 0),
  pago numeric(12, 2) not null check (pago >= 0),
  lista_criada_por uuid not null,
  visivel_para uuid[],
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  foreign key (lancamento_id, household_id)
    references public.lancamentos (id, household_id) on delete cascade,
  foreign key (membro_id, household_id)
    references public.household_members (id, household_id) on delete set null (membro_id)
);
create index lancamento_rateios_lancamento_idx on public.lancamento_rateios (lancamento_id);

alter table public.lancamento_rateios enable row level security;
create policy "lancamento_rateios: ler" on public.lancamento_rateios
  for select using (
    public.can_see_lista(household_id, lista_criada_por, visivel_para)
    and exists (
      select 1 from public.lancamentos l
       where l.id = lancamento_rateios.lancamento_id and l.household_id = lancamento_rateios.household_id)
  );

revoke all on public.lancamento_rateios from public, anon, authenticated;
grant select on public.lancamento_rateios to authenticated;

-- SECURITY DEFINER porque ninguém tem insert/delete na tabela: por isso confere aqui, à mão, quem pode o quê.
create or replace function public.dividir_compra(p_lista uuid, p_lancamento uuid, p_partes jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_lista public.listas_compras;
  v_gasto public.lancamentos;
  n integer;
begin
  if (select auth.uid()) is null then
    raise exception 'Sessão inválida.';
  end if;

  select * into v_lista from public.listas_compras where id = p_lista;
  if v_lista.id is null
     or not public.can_see_lista(v_lista.household_id, v_lista.created_by, v_lista.compartilhada_com) then
    raise exception 'Lista inválida.';
  end if;

  -- Trava o gasto: dois envios ao mesmo tempo não somam duas divisões.
  select * into v_gasto from public.lancamentos
   where id = p_lancamento and household_id = v_lista.household_id
     for update;
  if v_gasto.id is null
     or not public.can_see_resp(v_gasto.household_id, v_gasto.resp_type, v_gasto.resp_member_id)
     or not exists (
       select 1 from public.itens_compra i
        where i.lancamento_id = v_gasto.id and i.lista_id = v_lista.id and i.household_id = v_lista.household_id) then
    raise exception 'Este gasto não é de uma compra desta lista.';
  end if;

  if p_partes is null or jsonb_typeof(p_partes) <> 'array' then
    raise exception 'Divisão inválida.';
  end if;
  n := jsonb_array_length(p_partes);
  if n < 1 or n > 50 then
    raise exception 'A divisão vai de 1 a 50 pessoas.';
  end if;

  if (select coalesce(sum((p ->> 'devido')::numeric(12, 2)), 0) from jsonb_array_elements(p_partes) p) <> v_gasto.valor
     or (select coalesce(sum((p ->> 'pago')::numeric(12, 2)), 0) from jsonb_array_elements(p_partes) p) <> v_gasto.valor
  then
    raise exception 'As partes e os pagamentos precisam somar o valor do gasto.';
  end if;

  delete from public.lancamento_rateios where lancamento_id = v_gasto.id;
  insert into public.lancamento_rateios
    (household_id, lancamento_id, membro_id, nome, devido, pago, lista_criada_por, visivel_para, created_by)
  select
    v_gasto.household_id, v_gasto.id, nullif(p ->> 'membro_id', '')::uuid, btrim(p ->> 'nome'),
    (p ->> 'devido')::numeric(12, 2), (p ->> 'pago')::numeric(12, 2),
    v_lista.created_by, v_lista.compartilhada_com, (select auth.uid())
  from jsonb_array_elements(p_partes) p;
end;
$$;

revoke execute on function public.dividir_compra(uuid, uuid, jsonb) from public, anon;
grant execute on function public.dividir_compra(uuid, uuid, jsonb) to authenticated;

do $$
begin
  if has_function_privilege('anon', 'public.dividir_compra(uuid, uuid, jsonb)', 'execute')
     or has_table_privilege('authenticated', 'public.lancamento_rateios', 'insert')
     or has_table_privilege('authenticated', 'public.lancamento_rateios', 'update')
     or has_table_privilege('authenticated', 'public.lancamento_rateios', 'delete') then
    raise exception 'Privilégio indevido no rateio.';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'lancamento_rateios') <> 1 then
    raise exception 'lancamento_rateios deve ter exatamente 1 policy.';
  end if;
end
$$;

notify pgrst, 'reload schema';

commit;
