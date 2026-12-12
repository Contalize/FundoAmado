-- 0041: dividir_compra não apaga uma divisão que quem chama não enxerga. Só recria a função da 0040 (mesma
-- assinatura e privilégios); nenhuma tabela ou dado muda.
begin;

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

  -- Divisão que quem chama não enxerga (de uma lista restrita de outra pessoa) não se apaga por outra lista.
  if exists (
    select 1 from public.lancamento_rateios r
     where r.lancamento_id = v_gasto.id
       and not public.can_see_lista(r.household_id, r.lista_criada_por, r.visivel_para)) then
    raise exception 'Este gasto já tem uma divisão de outra lista.';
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

notify pgrst, 'reload schema';

commit;
